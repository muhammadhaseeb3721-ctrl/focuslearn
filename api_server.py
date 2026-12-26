"""
Flask API Server for FocusLearn
Integrates engagement monitoring, audio transcription, MCQ generation, and AI-powered analysis
"""

from flask import Flask, request, jsonify, send_file, g
from flask_cors import CORS
import math
import json
import os
import re
import uuid
import sqlite3
import hashlib
import hmac
import secrets
from functools import wraps
from contextlib import contextmanager
from pathlib import Path
from datetime import datetime, timedelta, timezone
import tempfile
import threading
import shutil
import traceback
import urllib.error
import urllib.request
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

# Import backend modules
# EngagementMonitor and AudioRecorder are in engagement_monitor.py
# Some files import from 'face' which may be an alias
try:
    from engagement_monitor import EngagementMonitor, AudioRecorder
except ImportError:
    try:
        # Try creating face.py as an alias if it doesn't exist
        import sys
        import engagement_monitor as face_module
        sys.modules['face'] = face_module
        from face import EngagementMonitor, AudioRecorder
    except ImportError:
        import traceback; traceback.print_exc(); print('Warning: Could not import EngagementMonitor.')
        EngagementMonitor = None
        AudioRecorder = None

from audiotranscription import get_large_audio_transcription_fixed_interval
from pose_question import pose_questions
from convert_to_mcq_data import convert_questions_to_mcq
from modules.utils import init_gemini_client, send_message, extract_json_from_gemini_response

app = Flask(__name__)
CORS(app)  # Enable CORS for frontend
app.config['SECRET_KEY'] = os.getenv('FOCUSLEARN_SIGNING_KEY') or secrets.token_hex(32)
app.config['MAX_CONTENT_LENGTH'] = 251 * 1024 * 1024
resource_link_signer = URLSafeTimedSerializer(app.config['SECRET_KEY'])

# In-memory session storage (in production, use Redis or database)
sessions = {}
WEB_DATABASE_PATH = Path(os.getenv(
    'FOCUSLEARN_DB_PATH',
    str(Path(__file__).resolve().parent / 'data' / 'focuslearn.sqlite3')
))
CLASSROOM_UPLOAD_DIR = Path(os.getenv(
    'FOCUSLEARN_UPLOAD_DIR',
    str(Path(__file__).resolve().parent / 'data' / 'classroom_uploads')
))
CLASSROOM_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Ensure directories exist
os.makedirs('data/sessions', exist_ok=True)
os.makedirs('data/audio', exist_ok=True)
os.makedirs('data/transcripts', exist_ok=True)
os.makedirs('output', exist_ok=True)


@contextmanager
def get_web_database():
    WEB_DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(WEB_DATABASE_PATH), timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_web_database():
    with get_web_database() as connection:
        connection.executescript('''
            CREATE TABLE IF NOT EXISTS web_users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                role TEXT NOT NULL CHECK (role IN ('student', 'teacher')),
                roll_number TEXT UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS web_tokens (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS web_reports (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL UNIQUE,
                user_id TEXT NOT NULL REFERENCES web_users(id),
                focus_pct REAL NOT NULL,
                confused_moments INTEGER NOT NULL,
                quiz_score REAL NOT NULL,
                weak_topics_json TEXT NOT NULL,
                flagged_timestamps_json TEXT NOT NULL,
                notes TEXT NOT NULL,
                transcript TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS web_reports_user_created
                ON web_reports(user_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS web_classrooms (
                id TEXT PRIMARY KEY,
                teacher_id TEXT NOT NULL REFERENCES web_users(id),
                title TEXT NOT NULL,
                code TEXT NOT NULL UNIQUE COLLATE NOCASE,
                is_live INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                live_started_at TEXT
            );
            CREATE TABLE IF NOT EXISTS web_classroom_archives (
                classroom_id TEXT PRIMARY KEY REFERENCES web_classrooms(id) ON DELETE CASCADE,
                archived_at TEXT NOT NULL,
                archived_by TEXT NOT NULL REFERENCES web_users(id)
            );
            CREATE TABLE IF NOT EXISTS web_classroom_members (
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                joined_at TEXT NOT NULL,
                PRIMARY KEY (classroom_id, user_id)
            );
            CREATE TABLE IF NOT EXISTS web_classroom_presence (
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                last_seen_at TEXT NOT NULL,
                PRIMARY KEY (classroom_id, user_id)
            );
            CREATE TABLE IF NOT EXISTS web_classroom_resources (
                id TEXT PRIMARY KEY,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                uploaded_by TEXT NOT NULL REFERENCES web_users(id),
                title TEXT NOT NULL,
                original_name TEXT NOT NULL,
                stored_name TEXT NOT NULL UNIQUE,
                resource_type TEXT NOT NULL CHECK (resource_type IN ('video', 'pdf')),
                mime_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS web_classroom_resources_created
                ON web_classroom_resources(classroom_id, created_at);
            CREATE TABLE IF NOT EXISTS web_classroom_signals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                sender_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                recipient_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                signal_type TEXT NOT NULL CHECK (signal_type IN ('offer', 'answer', 'ice')),
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS web_classroom_signals_recipient
                ON web_classroom_signals(classroom_id, recipient_id, id);
            CREATE TABLE IF NOT EXISTS web_classroom_settings (
                classroom_id TEXT PRIMARY KEY REFERENCES web_classrooms(id) ON DELETE CASCADE,
                demo_mode INTEGER NOT NULL DEFAULT 0,
                current_run_id TEXT,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS web_classroom_runs (
                id TEXT PRIMARY KEY,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                demo_mode INTEGER NOT NULL DEFAULT 0,
                started_at TEXT NOT NULL,
                ended_at TEXT
            );
            CREATE INDEX IF NOT EXISTS web_classroom_runs_class_started
                ON web_classroom_runs(classroom_id, started_at DESC);
            CREATE TABLE IF NOT EXISTS web_classroom_attendance (
                run_id TEXT NOT NULL REFERENCES web_classroom_runs(id) ON DELETE CASCADE,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                camera_on INTEGER NOT NULL DEFAULT 0,
                live_status TEXT NOT NULL DEFAULT 'unverified'
                    CHECK (live_status IN ('active', 'camera_off', 'away', 'sleeping', 'spoof', 'unverified')),
                attendance_status TEXT NOT NULL DEFAULT 'PRESENT'
                    CHECK (attendance_status IN ('PRESENT', 'ABSENT')),
                face_present INTEGER NOT NULL DEFAULT 0,
                absence_seconds INTEGER NOT NULL DEFAULT 0,
                active_seconds INTEGER NOT NULL DEFAULT 0,
                eyes_closed_seconds REAL NOT NULL DEFAULT 0,
                blink_count INTEGER NOT NULL DEFAULT 0,
                movement_score REAL NOT NULL DEFAULT 0,
                status_detail TEXT NOT NULL DEFAULT '',
                last_update_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (run_id, user_id)
            );
            CREATE INDEX IF NOT EXISTS web_classroom_attendance_class_status
                ON web_classroom_attendance(classroom_id, run_id, updated_at DESC);
            CREATE TABLE IF NOT EXISTS web_classroom_tasks (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES web_classroom_runs(id) ON DELETE CASCADE,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                created_by TEXT NOT NULL REFERENCES web_users(id),
                task_type TEXT NOT NULL CHECK (task_type IN ('pdf', 'question')),
                resource_id TEXT REFERENCES web_classroom_resources(id),
                prompt TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS web_classroom_tasks_run_created
                ON web_classroom_tasks(run_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS web_classroom_task_submissions (
                task_id TEXT NOT NULL REFERENCES web_classroom_tasks(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                answer TEXT NOT NULL,
                submitted_at TEXT NOT NULL,
                PRIMARY KEY (task_id, user_id)
            );
            CREATE TABLE IF NOT EXISTS web_classroom_reading_progress (
                task_id TEXT NOT NULL REFERENCES web_classroom_tasks(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                active_seconds INTEGER NOT NULL DEFAULT 0,
                scrolled INTEGER NOT NULL DEFAULT 0,
                progress_pct REAL NOT NULL DEFAULT 0,
                opened_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (task_id, user_id)
            );
            CREATE INDEX IF NOT EXISTS web_classroom_reading_user_updated
                ON web_classroom_reading_progress(user_id, updated_at DESC);
            CREATE TABLE IF NOT EXISTS web_classroom_live_video (
                run_id TEXT PRIMARY KEY REFERENCES web_classroom_runs(id) ON DELETE CASCADE,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                resource_id TEXT NOT NULL REFERENCES web_classroom_resources(id),
                published_by TEXT NOT NULL REFERENCES web_users(id),
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS web_classroom_video_progress (
                run_id TEXT NOT NULL REFERENCES web_classroom_runs(id) ON DELETE CASCADE,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                resource_id TEXT NOT NULL REFERENCES web_classroom_resources(id),
                active_seconds INTEGER NOT NULL DEFAULT 0,
                max_position_seconds REAL NOT NULL DEFAULT 0,
                duration_seconds REAL NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (run_id, user_id, resource_id)
            );
            CREATE TABLE IF NOT EXISTS web_classroom_checkins (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES web_classroom_runs(id) ON DELETE CASCADE,
                classroom_id TEXT NOT NULL REFERENCES web_classrooms(id) ON DELETE CASCADE,
                user_id TEXT NOT NULL REFERENCES web_users(id) ON DELETE CASCADE,
                state TEXT NOT NULL CHECK (state IN (
                    'focused', 'engaged', 'confused', 'bored',
                    'happy', 'worried', 'angry'
                )),
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS web_classroom_checkins_latest
                ON web_classroom_checkins(run_id, user_id, created_at DESC);
        ''')
        existing_report_columns = {
            row['name'] for row in connection.execute('PRAGMA table_info(web_reports)').fetchall()
        }
        report_migrations = {
            'concentrated_pct': "REAL NOT NULL DEFAULT 0",
            'engaged_pct': "REAL NOT NULL DEFAULT 0",
            'confused_pct': "REAL NOT NULL DEFAULT 0",
            'bored_pct': "REAL NOT NULL DEFAULT 0",
            'primary_state': "TEXT NOT NULL DEFAULT 'concentrated'",
            'dominant_emotion': "TEXT NOT NULL DEFAULT 'neutral'",
            'engagement_summary_json': "TEXT NOT NULL DEFAULT '{}'",
        }
        for column_name, column_def in report_migrations.items():
            if column_name not in existing_report_columns:
                connection.execute(f'ALTER TABLE web_reports ADD COLUMN {column_name} {column_def}')


ENGAGEMENT_STATE_KEYS = ('concentrated', 'engaged', 'confused', 'bored')


def normalize_engagement_scores(raw_scores):
    scores = {}
    for key in ENGAGEMENT_STATE_KEYS:
        try:
            value = float((raw_scores or {}).get(key, 0) or 0)
        except (TypeError, ValueError):
            value = 0.0
        scores[key] = round(max(0.0, min(100.0, value)), 1)
    return scores


def dominant_emotion_from_session(session, fallback='neutral'):
    counts = session.get('emotion_counts') or {}
    if counts:
        return max(counts, key=counts.get)
    monitor = session.get('monitor')
    if monitor and getattr(monitor, 'dominant_emotion', None):
        return str(monitor.dominant_emotion).strip().lower()
    return str(fallback or 'neutral').strip().lower()


def compute_session_engagement_summary(session, engagement_data):
    timeline = (engagement_data or {}).get('engagement_timeline') or []
    summary_stats = (engagement_data or {}).get('summary_statistics') or {}
    raw_avg = summary_stats.get('avg_scores') or {}
    if not raw_avg and timeline:
        raw_avg = {
            state: sum(float((point.get('scores') or {}).get(state, 0) or 0) for point in timeline) / len(timeline)
            for state in ENGAGEMENT_STATE_KEYS
        }
    avg_scores = normalize_engagement_scores(raw_avg)
    primary_state = max(avg_scores, key=avg_scores.get) if any(avg_scores.values()) else 'concentrated'
    dominant_emotion = dominant_emotion_from_session(session, summary_stats.get('dominant_emotion') or 'neutral')
    return avg_scores, primary_state, dominant_emotion


def format_report_seconds(total_seconds):
    safe = max(0, int(round(float(total_seconds or 0))))
    return f"{safe // 60:02d}:{safe % 60:02d}"


def build_engagement_report_from_session(session, engagement_data, mcq_results):
    timeline = (engagement_data or {}).get('engagement_timeline') or []
    avg_scores, primary_state, dominant_emotion = compute_session_engagement_summary(session, engagement_data)
    metadata = (engagement_data or {}).get('metadata') or {}
    duration_seconds = float(metadata.get('duration_seconds') or 0)
    if duration_seconds <= 0 and timeline:
        duration_seconds = float(timeline[-1].get('elapsed_seconds') or 0)
    total_time = f"{max(1, round(duration_seconds / 60))} min" if duration_seconds >= 60 else f"{max(0, round(duration_seconds))} sec"

    def level_label(val):
        if val >= 60:
            return 'High'
        if val >= 30:
            return 'Medium'
        return 'Low'

    sections = []
    if timeline:
        chunk_count = min(4, len(timeline))
        chunk_size = max(1, math.ceil(len(timeline) / chunk_count))
        for idx in range(0, len(timeline), chunk_size):
            chunk = timeline[idx:idx + chunk_size]
            if not chunk:
                continue
            chunk_scores = normalize_engagement_scores({
                state: sum(float((item.get('scores') or {}).get(state, 0) or 0) for item in chunk) / len(chunk)
                for state in ENGAGEMENT_STATE_KEYS
            })
            sec_primary = max(chunk_scores, key=chunk_scores.get)
            start_sec = float(chunk[0].get('elapsed_seconds') or 0)
            end_sec = float(chunk[-1].get('elapsed_seconds') or start_sec)
            sec_duration = max(1, round(end_sec - start_sec))
            sec_emotions = [item.get('emotion') for item in chunk if item.get('emotion')]
            sec_emotion = max(set(sec_emotions), key=sec_emotions.count) if sec_emotions else dominant_emotion
            rec_map = {
                'concentrated': 'Strong concentration detected during this segment. Keep this study pace.',
                'engaged': 'High engagement detected. Examples and active concepts landed well.',
                'confused': 'Elevated confusion signals detected. Consider rewatching this segment and reviewing its key formula.',
                'bored': 'Boredom signals rose here. Try short active-recall questions or pausing to summarize.',
            }
            sections.append({
                'title': f'Session Segment {len(sections) + 1}',
                'duration': f'{sec_duration} sec' if sec_duration < 60 else f'{round(sec_duration / 60, 1)} min',
                'startTime': format_report_seconds(start_sec),
                'endTime': format_report_seconds(end_sec),
                'primaryState': sec_primary,
                'dominantEmotion': str(sec_emotion).capitalize(),
                'metrics': {
                    **chunk_scores,
                    'focus': chunk_scores['concentrated'],
                    'engagement': chunk_scores['engaged'],
                    'confusion': chunk_scores['confused'],
                },
                'analysis': {
                    'primaryState': sec_primary.capitalize(),
                    'dominantEmotion': str(sec_emotion).capitalize(),
                    'focusLevel': level_label(chunk_scores['concentrated']),
                    'confusionLevel': level_label(chunk_scores['confused']),
                    'recommendation': rec_map[sec_primary],
                },
                'highlights': [
                    f"Primary state: {sec_primary.capitalize()} ({round(chunk_scores[sec_primary])}%)",
                    f"Dominant emotion: {str(sec_emotion).capitalize()}",
                    f"Concentrated {round(chunk_scores['concentrated'])}% · Engaged {round(chunk_scores['engaged'])}% · Confused {round(chunk_scores['confused'])}% · Bored {round(chunk_scores['bored'])}%",
                ],
            })
    else:
        sections.append({
            'title': 'Full Lecture Session',
            'duration': total_time,
            'startTime': '00:00',
            'endTime': format_report_seconds(duration_seconds),
            'primaryState': primary_state,
            'dominantEmotion': dominant_emotion.capitalize(),
            'metrics': {
                **avg_scores,
                'focus': avg_scores['concentrated'],
                'engagement': avg_scores['engaged'],
                'confusion': avg_scores['confused'],
            },
            'analysis': {
                'primaryState': primary_state.capitalize(),
                'dominantEmotion': dominant_emotion.capitalize(),
                'focusLevel': level_label(avg_scores['concentrated']),
                'confusionLevel': level_label(avg_scores['confused']),
                'recommendation': 'No live camera frames were analyzed for this session yet. Keep your camera active during monitoring for per-segment breakdowns.',
            },
            'highlights': [
                f"Primary state: {primary_state.capitalize()}",
                f"Dominant emotion: {dominant_emotion.capitalize()}",
            ],
        })

    quiz_correct = sum(1 for r in (mcq_results or []) if r.get('isCorrect', False))
    quiz_total = len(mcq_results or [])
    insights = [
        {
            'type': 'strength' if primary_state in ('concentrated', 'engaged') else 'improvement',
            'title': f'Primary State: {primary_state.capitalize()}',
            'description': (
                f"Across this session, your dominant AI-detected emotion was {dominant_emotion.capitalize()}. "
                f"Average scores — Concentrated: {round(avg_scores['concentrated'])}%, "
                f"Engaged: {round(avg_scores['engaged'])}%, "
                f"Confused: {round(avg_scores['confused'])}%, "
                f"Bored: {round(avg_scores['bored'])}%."
            ),
        },
        {
            'type': 'improvement' if avg_scores['confused'] >= 30 else 'recommendation',
            'title': 'Confusion & Focus Review',
            'description': (
                f"Confused signals averaged {round(avg_scores['confused'])}% while Concentrated averaged "
                f"{round(avg_scores['concentrated'])}%. Revisit flagged segments where Confused or Bored peaked."
            ),
        },
    ]
    if quiz_total:
        insights.append({
            'type': 'strength' if quiz_correct / quiz_total >= 0.7 else 'weakness',
            'title': 'Quiz Alignment',
            'description': f'You answered {quiz_correct} of {quiz_total} MCQs correctly ({round(quiz_correct / quiz_total * 100)}%).',
        })

    return {
        'title': 'Your Learning Report',
        'lectureTitle': metadata.get('lecture_name') or session.get('lecture_name') or 'Live Lecture',
        'date': (session.get('start_time') or datetime.now(timezone.utc).isoformat())[:10],
        'source': 'ai-session',
        'primaryState': primary_state,
        'dominantEmotion': dominant_emotion.capitalize(),
        'engagementScores': avg_scores,
        'overallStats': {
            'concentrated': round(avg_scores['concentrated']),
            'engaged': round(avg_scores['engaged']),
            'confused': round(avg_scores['confused']),
            'bored': round(avg_scores['bored']),
            'averageFocus': round(avg_scores['concentrated']),
            'averageEngagement': round(avg_scores['engaged']),
            'averageConfusion': round(avg_scores['confused']),
            'averageBored': round(avg_scores['bored']),
            'primaryState': primary_state.capitalize(),
            'dominantEmotion': dominant_emotion.capitalize(),
            'totalTime': total_time,
        },
        'sections': sections,
        'insights': insights,
        'dataPoints': len(timeline),
        'timeDistribution': {
            'concentrated': round(avg_scores['concentrated']),
            'engaged': round(avg_scores['engaged']),
            'confused': round(avg_scores['confused']),
            'bored': round(avg_scores['bored']),
        },
    }


def create_web_token(user_id):
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=12)).isoformat()
    with get_web_database() as connection:
        connection.execute(
            'INSERT INTO web_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
            (hashlib.sha256(token.encode('utf-8')).hexdigest(), user_id, expires_at)
        )
    return token


def web_auth_required(required_role=None):
    def decorator(handler):
        @wraps(handler)
        def wrapped(*args, **kwargs):
            authorization = request.headers.get('Authorization', '')
            token = authorization[7:].strip() if authorization.lower().startswith('bearer ') else ''
            if not token:
                return jsonify({'error': 'Authentication required'}), 401

            token_hash = hashlib.sha256(token.encode('utf-8')).hexdigest()
            with get_web_database() as connection:
                row = connection.execute('''
                    SELECT u.id, u.full_name, u.email, u.role, u.roll_number
                    FROM web_tokens t
                    JOIN web_users u ON u.id = t.user_id
                    WHERE t.token_hash = ? AND t.expires_at > ?
                ''', (token_hash, datetime.now(timezone.utc).isoformat())).fetchone()

            if row is None:
                return jsonify({'error': 'Session expired. Please sign in again.'}), 401
            if required_role and row['role'] != required_role:
                return jsonify({'error': 'You do not have permission to access this resource.'}), 403

            g.web_user = dict(row)
            g.web_token_hash = token_hash
            return handler(*args, **kwargs)
        return wrapped
    return decorator


def owns_web_session(session_id):
    session = sessions.get(session_id)
    return bool(session and session.get('student_user_id') == g.web_user['id'])


initialize_web_database()


def audio_to_json(audio_path):
    """
    Convert audio file to JSON transcript format.
    Uses get_large_audio_transcription_fixed_interval and formats the output.
    """
    try:
        # Check if file exists and is a supported format
        audio_file = Path(audio_path)
        if not audio_file.exists():
            print(f"Audio file not found: {audio_path}")
            return []
        
        # Check file extension
        if audio_file.suffix.lower() not in ['.wav', '.webm', '.mp3', '.m4a']:
            print(f"Unsupported audio format: {audio_file.suffix}")
            return []
        
        # Transcribe audio in 1-minute chunks
        # Note: get_large_audio_transcription_fixed_interval expects WAV, may need conversion
        results_json = get_large_audio_transcription_fixed_interval(audio_path, minutes=1)
        
        # Parse JSON string to list
        if isinstance(results_json, str):
            results = json.loads(results_json)
        else:
            results = results_json
        
        # Format to match expected structure
        formatted_results = []
        for item in results:
            # Parse summary if it's a string
            summary = item.get('summary', {})
            if isinstance(summary, str):
                try:
                    summary = json.loads(summary)
                except:
                    summary = {"5_word_summary": summary[:50], "20_word_summary": summary}
            
            start_time = item.get('start_time', '')
            end_time = item.get('end_time', '')
            if isinstance(start_time, (int, float)):
                start_time = datetime.fromtimestamp(start_time).isoformat() + 'Z'
            if isinstance(end_time, (int, float)):
                end_time = datetime.fromtimestamp(end_time).isoformat() + 'Z'

            formatted_results.append({
                'start_time': start_time,
                'end_time': end_time,
                'text': item.get('text', ''),
                'summary': summary
            })
        
        # Save transcript to file for easy access
        transcript_file = Path('data/transcripts') / f"transcript_{audio_file.stem}.json"
        with open(transcript_file, 'w') as f:
            json.dump(formatted_results, f, indent=2)
        print(f"Transcript saved to: {transcript_file}")
        
        return formatted_results
    except Exception as e:
        print(f"Error in audio_to_json: {e}")
        import traceback
        traceback.print_exc()
        return []


@app.route('/api/engagement/start', methods=['POST'])
@web_auth_required()
def start_engagement():
    """Start a new engagement monitoring session"""
    try:
        data = request.get_json() or {}
        lecture_name = data.get('lecture_name', 'Live Lecture')
        
        # Generate session ID
        session_id = str(uuid.uuid4())
        
        # Initialize engagement monitor
        if EngagementMonitor is None:
            return jsonify({'error': 'EngagementMonitor not available'}), 500
        
        monitor = EngagementMonitor(
            analysis_interval=30,
            history_length=200,
            lecture_name=lecture_name
        )
        
        # Initialize audio recorder
        if AudioRecorder is None:
            return jsonify({'error': 'AudioRecorder not available'}), 500
        
        timestamp_str = datetime.now().strftime('%Y-%m-%d_%H-%M-%S')
        audio_filepath = Path('data/audio') / f"audio_{session_id}_{timestamp_str}.wav"
        audio_filepath.parent.mkdir(parents=True, exist_ok=True)
        audio_recorder = AudioRecorder(audio_filepath)
        
        # Start recording
        monitor.start_recording()
        try:
            audio_recording_started = audio_recorder.start_recording()
        except Exception as audio_err:
            audio_recording_started = False
            print('Cloud audio recorder skipped:', audio_err)
        
        # Store session data
        sessions[session_id] = {
            'monitor': monitor,
            'audio_recorder': audio_recorder,
            'audio_filepath': audio_filepath if audio_recording_started else None,
            'start_time': datetime.now().isoformat(),
            'lecture_name': lecture_name,
            'student_user_id': g.web_user['id'],
            'lock': threading.Lock(),
            'emotion_counts': {},
        }
        
        return jsonify({
            'sessionId': session_id,
            'success': True,
            'message': 'Engagement monitoring started'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/current/<session_id>', methods=['GET'])
@web_auth_required()
def get_current_engagement(session_id):
    """Get current engagement scores for a session"""
    try:
        if not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        monitor = sessions[session_id]['monitor']
        scores = normalize_engagement_scores(monitor.current_scores)
        primary_state = max(scores, key=scores.get) if any(scores.values()) else 'concentrated'
        emotion = str(monitor.dominant_emotion or 'neutral').strip().lower()
        
        return jsonify({
            'scores': scores,
            'state': primary_state,
            'primaryState': primary_state,
            'emotion': emotion,
            'dominantEmotion': emotion.capitalize(),
            'confidence': round(max(0.0, min(100.0, float(monitor.confidence or 0))), 1),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/frame', methods=['POST'])
@web_auth_required()
def analyze_engagement_frame():
    """Analyze a single webcam frame with the AI emotion & engagement detector."""
    try:
        session_id = request.form.get('session_id') or (request.get_json(silent=True) or {}).get('session_id')
        if not session_id or not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404

        if 'frame' not in request.files:
            return jsonify({'error': 'No video frame uploaded'}), 400

        frame_bytes = request.files['frame'].read()
        if not frame_bytes:
            return jsonify({'error': 'Uploaded frame is empty'}), 400

        import cv2
        import numpy as np

        np_buffer = np.frombuffer(frame_bytes, dtype=np.uint8)
        frame = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
        if frame is None:
            return jsonify({'error': 'Could not decode uploaded frame'}), 400

        session = sessions[session_id]
        monitor = session['monitor']
        lock = session.setdefault('lock', threading.Lock())
        with lock:
            analyzed = monitor.analyze_frame(frame)
            if not analyzed:
                return jsonify({
                    'success': False,
                    'faceDetected': False,
                    'error': 'Face analysis could not process this frame.',
                }), 422

            scores = normalize_engagement_scores(monitor.current_scores)
            primary_state = max(scores, key=scores.get)
            emotion = str(monitor.dominant_emotion or 'neutral').strip().lower()
            emotion_counts = session.setdefault('emotion_counts', {})
            emotion_counts[emotion] = emotion_counts.get(emotion, 0) + 1
            session['last_scores'] = scores
            session['last_primary_state'] = primary_state
            session['last_dominant_emotion'] = emotion

        return jsonify({
            'success': True,
            'faceDetected': True,
            'source': 'ai',
            'scores': scores,
            'state': primary_state,
            'primaryState': primary_state,
            'emotion': emotion,
            'dominantEmotion': emotion.capitalize(),
            'confidence': round(max(0.0, min(100.0, float(scores[primary_state]))), 1),
        })
    except ImportError as import_error:
        return jsonify({'error': f'AI vision dependencies unavailable: {import_error}'}), 503
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/stop', methods=['POST'])
@web_auth_required()
def stop_engagement():
    """Stop engagement monitoring and process audio"""
    try:
        session_id = None
        submitted_transcript = None
        submitted_flags = None
        
        # Get session ID from form data or JSON
        if request.is_json:
            data = request.get_json()
            session_id = data.get('session_id')
            submitted_transcript = data.get('transcript')
            submitted_flags = data.get('flagged_moments')
        else:
            # Form data (when audio file is uploaded)
            session_id = request.form.get('session_id')
            submitted_transcript = request.form.get('transcript')
            submitted_flags = request.form.get('flagged_moments')
        
        if not session_id:
            return jsonify({'error': 'Session ID not provided'}), 400
        
        if not owns_web_session(session_id):
            return jsonify({'error': f'Session not found: {session_id}'}), 404
        
        print(f"Stopping engagement session: {session_id}")
        
        session = sessions[session_id]
        monitor = session['monitor']
        audio_recorder = session.get('audio_recorder')
        audio_filepath = session.get('audio_filepath')
        
        # Stop backend audio recording (if it was started)
        if audio_recorder:
            try:
                if hasattr(audio_recorder, 'stop_recording'):
                    audio_recorder.stop_recording()
                if hasattr(audio_recorder, 'cleanup'):
                    audio_recorder.cleanup()
                print("Backend audio recorder stopped")
            except Exception as e:
                print(f"Error stopping backend audio recorder: {e}")
        
        # Initialize audio_filepath variable
        final_audio_filepath = None
        
        # Use backend recorded audio as fallback if no file uploaded
        if audio_filepath and Path(audio_filepath).exists():
            final_audio_filepath = Path(audio_filepath)
            print(f"Using backend recorded audio: {final_audio_filepath}")
        
        # Handle uploaded audio file if provided (from frontend)
        if 'audio' in request.files:
            audio_file = request.files['audio']
            if audio_file.filename:
                # Determine file extension from content type or filename
                original_filename = audio_file.filename
                file_ext = Path(original_filename).suffix.lower()
                if not file_ext or file_ext not in ['.webm', '.wav', '.mp3', '.m4a']:
                    # Try to determine from content type
                    content_type = audio_file.content_type or ''
                    if 'webm' in content_type:
                        file_ext = '.webm'
                    elif 'wav' in content_type:
                        file_ext = '.wav'
                    else:
                        file_ext = '.webm'  # Default to webm for MediaRecorder
                
                # Save uploaded audio with original extension
                uploaded_filepath = Path('data/audio') / f"uploaded_{session_id}{file_ext}"
                audio_file.save(str(uploaded_filepath))
                print(f"Saved uploaded audio to: {uploaded_filepath}")
                
                # Convert to wav for transcription (required for speech_recognition)
                wav_filepath = Path('data/audio') / f"audio_{session_id}.wav"
                try:
                    from pydub import AudioSegment
                    print(f"Converting {uploaded_filepath} to WAV format...")
                    # Detect format from file extension
                    input_format = file_ext[1:] if file_ext.startswith('.') else 'webm'
                    audio_segment = AudioSegment.from_file(str(uploaded_filepath), format=input_format)
                    # Export as WAV with standard settings
                    audio_segment.export(str(wav_filepath), format="wav")
                    final_audio_filepath = wav_filepath
                    print(f"Converted to WAV: {wav_filepath}")
                except ImportError:
                    print("Error: pydub not installed. Cannot convert audio format.")
                    print("Install with: pip install pydub")
                    # Try to use original file (may fail with speech_recognition)
                    final_audio_filepath = uploaded_filepath
                except Exception as e:
                    print(f"Error converting webm to wav: {e}")
                    print("This usually means ffmpeg is not installed.")
                    print("Install ffmpeg using the package manager for your operating system.")
                    # Try to use original file (may fail with speech_recognition)
                    final_audio_filepath = uploaded_filepath
                    print("Will attempt transcription with original format; it may fail.")
        
        # Export engagement data (locked so concurrent frames cannot mutate deques)
        print("Exporting engagement data...")
        lock = session.setdefault('lock', threading.Lock())
        with lock:
            engagement_filepath = monitor.export_data(audio_path=final_audio_filepath)
        print(f"Engagement data exported to: {engagement_filepath}")
        
        # Load engagement data
        with open(engagement_filepath, 'r', encoding='utf-8') as f:
            engagement_data = json.load(f)
        
        # Process audio transcription if audio file exists
        transcript_data = None
        transcript_file_path = None
        if final_audio_filepath and Path(final_audio_filepath).exists():
            try:
                print(f"Starting audio transcription for: {final_audio_filepath}")
                transcript_data = audio_to_json(str(final_audio_filepath))
                # Get the transcript file path that was saved
                transcript_file_path = Path('data/transcripts') / f"transcript_{Path(final_audio_filepath).stem}.json"
                if transcript_data:
                    print(f"Transcription complete: {len(transcript_data)} segments")
                else:
                    print("Transcription returned empty data")
            except Exception as e:
                print(f"Error transcribing audio: {e}")
                import traceback
                traceback.print_exc()
                transcript_data = []
        elif final_audio_filepath:
            print(f"Audio file path provided but it does not exist: {final_audio_filepath}")
        else:
            print("No audio file available for transcription")
        
        if not transcript_data and submitted_transcript:
            try:
                transcript_data = json.loads(submitted_transcript) if isinstance(submitted_transcript, str) else submitted_transcript
                if not isinstance(transcript_data, list):
                    return jsonify({'error': 'Transcript must be a list of lecture segments.'}), 400
            except json.JSONDecodeError:
                return jsonify({'error': 'Transcript data is not valid JSON.'}), 400
        if isinstance(submitted_flags, str):
            try:
                submitted_flags = json.loads(submitted_flags)
            except json.JSONDecodeError:
                return jsonify({'error': 'Flagged moments data is not valid JSON.'}), 400
        if submitted_flags is not None and not isinstance(submitted_flags, list):
            return jsonify({'error': 'Flagged moments must be a list.'}), 400

        # Store processed data
        avg_scores, primary_state, dominant_emotion = compute_session_engagement_summary(session, engagement_data)
        engagement_data.setdefault('summary_statistics', {})['avg_scores'] = avg_scores
        engagement_data['summary_statistics']['primary_state'] = primary_state
        engagement_data['summary_statistics']['dominant_emotion'] = dominant_emotion
        session['engagement_data'] = engagement_data
        session['transcript_data'] = transcript_data
        session['flagged_moments'] = submitted_flags or []
        session['transcript_file'] = str(transcript_file_path) if transcript_file_path else None
        session['end_time'] = datetime.now().isoformat()
        session['audio_filepath'] = str(final_audio_filepath) if final_audio_filepath else None
        
        # Prepare response with audio file info
        response_data = {
            'sessionId': session_id,
            'engagementData': engagement_data,
            'transcript': transcript_data,
            'avgScores': avg_scores,
            'primaryState': primary_state,
            'dominantEmotion': dominant_emotion.capitalize(),
            'success': True
        }
        
        # Add audio file info if available
        if final_audio_filepath and Path(final_audio_filepath).exists():
            audio_path_obj = Path(final_audio_filepath)
            response_data['audioFile'] = {
                'path': str(final_audio_filepath),
                'exists': True,
                'format': audio_path_obj.suffix,
                'size': audio_path_obj.stat().st_size
            }
        else:
            response_data['audioFile'] = {
                'exists': False,
                'message': 'No audio file recorded'
            }
        
        # Add transcript file info
        if transcript_file_path and transcript_file_path.exists():
            response_data['transcriptFile'] = {
                'path': str(transcript_file_path),
                'exists': True,
                'size': transcript_file_path.stat().st_size
            }
        
        return jsonify(response_data)
    except Exception as e:
        print(f"Error in stop_engagement: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/data/<session_id>', methods=['GET'])
@web_auth_required()
def get_engagement_data(session_id):
    """Get full engagement data for a session"""
    try:
        if not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        if 'engagement_data' not in session:
            return jsonify({'error': 'Engagement data not available yet'}), 404
        
        response_data = session['engagement_data'].copy()
        
        # Add audio file info
        audio_filepath = session.get('audio_filepath')
        if audio_filepath:
            audio_path = Path(audio_filepath)
            if audio_path.exists():
                response_data['audioFile'] = {
                    'path': str(audio_path),
                    'exists': True,
                    'format': audio_path.suffix,
                    'size': audio_path.stat().st_size
                }
            else:
                response_data['audioFile'] = {
                    'exists': False,
                    'path': str(audio_path)
                }
        else:
            response_data['audioFile'] = {
                'exists': False,
                'message': 'No audio file path stored'
            }
        
        # Add transcript file info
        transcript_file = session.get('transcript_file')
        if transcript_file:
            transcript_path = Path(transcript_file)
            if transcript_path.exists():
                response_data['transcriptFile'] = {
                    'path': str(transcript_path),
                    'exists': True,
                    'size': transcript_path.stat().st_size
                }
            else:
                response_data['transcriptFile'] = {
                    'exists': False,
                    'path': str(transcript_path)
                }
        
        return jsonify(response_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/audio/<session_id>', methods=['GET'])
@web_auth_required()
def get_audio_file(session_id):
    """Download the audio file for a session"""
    try:
        if not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        audio_filepath = session.get('audio_filepath')
        
        if not audio_filepath:
            return jsonify({'error': 'No audio file for this session'}), 404
        
        audio_path = Path(audio_filepath)
        if not audio_path.exists():
            return jsonify({'error': 'Audio file not found'}), 404
        
        return send_file(
            str(audio_path),
            as_attachment=True,
            download_name=f"lecture_audio_{session_id}{audio_path.suffix}"
        )
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/engagement/transcript/<session_id>', methods=['GET'])
@web_auth_required()
def get_transcript_file(session_id):
    """Download or view the transcript file for a session"""
    try:
        if not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        transcript_file = session.get('transcript_file')
        
        if not transcript_file:
            return jsonify({'error': 'No transcript file for this session'}), 404
        
        transcript_path = Path(transcript_file)
        if not transcript_path.exists():
            return jsonify({'error': 'Transcript file not found'}), 404
        
        # Return as JSON
        with open(transcript_path, 'r') as f:
            transcript_data = json.load(f)
        
        return jsonify({
            'sessionId': session_id,
            'transcriptFile': str(transcript_path),
            'transcript': transcript_data
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/sentiment-timeline/<session_id>', methods=['GET'])
@web_auth_required()
def get_sentiment_timeline(session_id):
    """Get sentiment timeline formatted for frontend graphs"""
    try:
        if not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        if 'engagement_data' not in session:
            return jsonify({'error': 'Engagement data not available yet'}), 404
        
        engagement_data = session['engagement_data']
        transcript_data = session.get('transcript_data', [])
        timeline = engagement_data.get('engagement_timeline', [])
        
        # Transform to frontend format
        sentiment_timeline = []
        for entry in timeline:
            scores = entry.get('scores', {})
            
            # Find matching transcript for lectureContent
            lecture_content = ''
            if transcript_data:
                entry_time = datetime.fromisoformat(entry['timestamp'].replace('Z', '+00:00'))
                for transcript in transcript_data:
                    try:
                        start = datetime.fromisoformat(transcript['start_time'].replace('Z', '+00:00'))
                        end = datetime.fromisoformat(transcript['end_time'].replace('Z', '+00:00'))
                        if start <= entry_time <= end:
                            summary = transcript.get('summary', {})
                            if isinstance(summary, dict):
                                lecture_content = summary.get('5_word_summary', '')
                            break
                    except:
                        continue
            
            sentiment_timeline.append({
                'timestamp': entry['timestamp'],
                'bored': (scores.get('bored', 0) / 100),
                'confused': (scores.get('confused', 0) / 100),
                'engaged': (scores.get('engaged', 0) / 100),
                'frustrated': 0,  # Not in backend
                'excited': (scores.get('engaged', 0) * 0.3 / 100),
                'lectureContent': lecture_content
            })
        
        return jsonify(sentiment_timeline)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


def transcript_segments(transcript_data):
    if not isinstance(transcript_data, list):
        return []
    return [
        {
            **segment,
            'text': str(segment.get('text') or segment.get('transcript') or '').strip(),
        }
        for segment in transcript_data
        if isinstance(segment, dict) and str(segment.get('text') or segment.get('transcript') or '').strip()
    ]


def readable_topic(value, fallback):
    label = re.sub(r'([a-z])([A-Z])', r'\1 \2', str(value or '')).replace('_', ' ').replace('-', ' ').strip()
    return label.title() if label else fallback


def build_offline_summary(transcript_data, flagged_moments, start_time):
    segments = transcript_segments(transcript_data)
    if not segments:
        raise ValueError('The lecture transcript is empty.')
    grouped = {}
    for index, segment in enumerate(segments):
        topic = readable_topic(segment.get('chapterId') or segment.get('topic'), f'Lecture topic {index + 1}')
        grouped.setdefault(topic, []).append(segment)
    sections = []
    for topic, topic_segments in grouped.items():
        duration = sum(max(0, int(segment.get('duration') or 0)) for segment in topic_segments)
        sections.append({
            'title': topic,
            'duration': f'{duration} sec' if duration else '',
            'keyPoints': [segment['text'] for segment in topic_segments[:4]],
            'concepts': [],
            'examples': [],
        })
    weak_topics = list(dict.fromkeys(
        str(moment.get('topic')).strip()
        for moment in flagged_moments
        if isinstance(moment, dict) and moment.get('topic')
    ))
    next_steps = [f'Review {topic} and replay its lecture segment.' for topic in weak_topics[:4]]
    if not next_steps:
        next_steps = ['Complete the targeted MCQ quiz, then revisit any missed concepts.']
    first_segment = segments[0]
    return {
        'title': 'Lecture Summary',
        'lectureTitle': readable_topic(first_segment.get('chapterId') or first_segment.get('topic'), 'Lecture study notes'),
        'date': start_time or datetime.now(timezone.utc).isoformat(),
        'duration': f'{sum(max(0, int(segment.get("duration") or 0)) for segment in segments)} sec',
        'instructor': 'FocusLearn offline study engine',
        'sections': sections,
        'overallTakeaways': [segment['text'] for segment in segments[:4]],
        'nextSteps': next_steps,
        'source': 'offline',
    }


def build_offline_mcqs(transcript_data):
    segments = transcript_segments(transcript_data)
    statements = []
    for segment in segments:
        topic = readable_topic(segment.get('chapterId') or segment.get('topic'), 'Lecture concept')
        sentences = [sentence.strip() for sentence in re.split(r'(?<=[.!?])\s+', segment['text']) if sentence.strip()]
        for sentence in sentences:
            statements.append({'topic': topic, 'text': sentence})
    if not statements:
        raise ValueError('The lecture transcript is empty; quiz questions cannot be created.')

    questions = []
    for index in range(min(3, len(statements))):
        answer = statements[index]
        distractors = [
            item['text'] for other_index, item in enumerate(statements)
            if other_index != index and item['text'] != answer['text']
        ][:3]
        choices = [answer['text'], *distractors]
        while len(choices) < 4:
            choices.append('None of the other statements matches this lecture point.')
        correct_answer = index % 4
        choices[0], choices[correct_answer] = choices[correct_answer], choices[0]
        questions.append({
            'id': index + 1,
            'topic': answer['topic'],
            'question': f"Which statement was made about {answer['topic']}?",
            'options': choices,
            'correctAnswer': correct_answer,
            'explanation': f'This answer is taken directly from the lecture transcript: {answer["text"]}',
        })
    title = readable_topic(segments[0].get('chapterId') or segments[0].get('topic'), 'Lecture Quiz')
    return {'lectureTitle': f'{title} Quiz', 'questions': questions, 'source': 'offline'}


@app.route('/api/lecture/summary', methods=['POST'])
@web_auth_required()
def generate_lecture_summary():
    """Generate lecture summary from transcript"""
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        
        if not session_id or not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        transcript_data = transcript_segments(session.get('transcript_data', []))
        if not transcript_data:
            return jsonify({'error': 'No transcript data available'}), 400
        full_text = ' '.join(item['text'] for item in transcript_data)
        flagged_moments = session.get('flagged_moments', [])
        summary_data = None
        try:
            client = init_gemini_client()
            summary_prompt = f"""Based on the following lecture transcript, create a comprehensive lecture summary in JSON format:
{{
    "title": "Lecture Summary",
    "lectureTitle": "Generated from transcript",
    "date": "{session.get('start_time', datetime.now().isoformat())}",
    "duration": "Calculated from transcript",
    "instructor": "Unknown",
    "sections": [
        {{
            "title": "Section title",
            "duration": "X minutes",
            "keyPoints": ["point1", "point2"],
            "concepts": [
                {{"term": "term1", "definition": "definition1"}}
            ],
            "examples": ["example1", "example2"]
        }}
    ],
    "overallTakeaways": ["takeaway1", "takeaway2"],
    "nextSteps": ["step1", "step2"]
}}

Transcript:
{full_text[:8000]}  # Limit to avoid token limits
"""
            summary_raw = send_message(client, message=summary_prompt, max_tokens=2000)
            summary_data = extract_json_from_gemini_response(summary_raw)
            if not isinstance(summary_data, dict):
                raise ValueError('Gemini returned an invalid summary format.')
            summary_data.setdefault('source', 'gemini')
        except Exception as error:
            summary_data = build_offline_summary(
                transcript_data,
                flagged_moments,
                session.get('start_time', datetime.now(timezone.utc).isoformat()),
            )
            summary_data['generationNotice'] = f'Offline notes were used because AI generation was unavailable ({type(error).__name__}).'

        session['lecture_summary'] = summary_data
        return jsonify(summary_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/lecture/mcqs', methods=['POST'])
@web_auth_required()
def generate_mcqs():
    """Generate MCQs from engagement data and transcript"""
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        
        if not session_id or not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        engagement_data = session.get('engagement_data')
        transcript_data = session.get('transcript_data', [])
        
        if not engagement_data:
            return jsonify({'error': 'Engagement data not available'}), 400
        
        # Get engagement timeline
        emotion_data = engagement_data.get('engagement_timeline', [])
        
        # Parse transcript
        if isinstance(transcript_data, list):
            transcript_dict = transcript_segments(transcript_data)
        elif isinstance(transcript_data, str):
            transcript_dict = [
                {'text': text.strip()}
                for text in re.split(r'(?<=[.!?])\s+', transcript_data)
                if text.strip()
            ]
        else:
            transcript_dict = []
        if not transcript_dict:
            return jsonify({'error': 'No transcript data available to generate quiz questions.'}), 400

        try:
            client = init_gemini_client()
        except Exception as error:
            mcq_data = build_offline_mcqs(transcript_dict)
            session['mcq_data'] = mcq_data
            session['mcq_generation_notice'] = f'Offline quiz used because AI generation was unavailable ({type(error).__name__}).'
            return jsonify(mcq_data)
        
        # Generate MCQs using wrapper logic
        # Use lower thresholds to ensure we get some questions
        # Also check if we have enough data points
        if not emotion_data or len(emotion_data) < 5:
            # Not enough engagement data, generate questions from transcript only
            print("Warning: Not enough engagement data, generating questions from transcript only")
            unique_sessions = []
            # Generate questions from transcript segments
            if transcript_dict and len(transcript_dict) > 0:
                for i, transcript_segment in enumerate(transcript_dict[:5]):  # Use first 5 segments
                    # Generate questions for this segment
                    question_prompt = f"""Based on the following lecture transcript segment, generate 2-3 multiple choice questions in JSON format:
{{
    "question_1": {{
        "question": "Question text here",
        "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4"],
        "answer": 0,
        "explanation": "Explanation here"
    }},
    "question_2": {{...}}
}}

Transcript segment:
{transcript_segment.get('text', '')[:1000]}

Return ONLY valid JSON with no additional text."""
                    
                    try:
                        question_raw = send_message(client, message=question_prompt, max_tokens=1000)
                        questions = extract_json_from_gemini_response(question_raw)
                        
                        unique_sessions.append({
                            'start_time': transcript_segment.get('start_time', ''),
                            'end_time': transcript_segment.get('end_time', ''),
                            'text': transcript_segment.get('text', ''),
                            'summary': transcript_segment.get('summary', {}),
                            'questions': questions
                        })
                    except Exception as e:
                        print(f"Error generating questions for segment {i}: {e}")
                        continue
        else:
            # Use engagement-based question generation
            emotion_thresholds = {
                "bored": 20,  # Lower threshold to catch more periods
                "confused": 20,
            }
            
            try:
                _, unique_sessions = pose_questions(
                    client=client,
                    data=emotion_data,
                    transcript_dict=transcript_dict,
                    target=emotion_thresholds,
                    nos_entry_before=2
                )
            except Exception as error:
                print(f"AI engagement quiz generation failed; using offline quiz ({type(error).__name__}).")
                unique_sessions = []
            
            # If no questions generated from engagement, generate from transcript
            if not unique_sessions or len(unique_sessions) == 0:
                print("No questions from engagement data, generating from transcript")
                unique_sessions = []
                if transcript_dict and len(transcript_dict) > 0:
                    for i, transcript_segment in enumerate(transcript_dict[:3]):  # Use first 3 segments
                        question_prompt = f"""Based on the following lecture transcript segment, generate 2 multiple choice questions in JSON format:
{{
    "question_1": {{
        "question": "Question text here",
        "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4"],
        "answer": 0,
        "explanation": "Explanation here"
    }},
    "question_2": {{...}}
}}

Transcript segment:
{transcript_segment.get('text', '')[:1000]}

Return ONLY valid JSON with no additional text."""
                        
                        try:
                            question_raw = send_message(client, message=question_prompt, max_tokens=1000)
                            questions = extract_json_from_gemini_response(question_raw)
                            
                            unique_sessions.append({
                                'start_time': transcript_segment.get('start_time', ''),
                                'end_time': transcript_segment.get('end_time', ''),
                                'text': transcript_segment.get('text', ''),
                                'summary': transcript_segment.get('summary', {}),
                                'questions': questions
                            })
                        except Exception as e:
                            print(f"Error generating questions for segment {i}: {e}")
                            continue
        
        # Generate title
        title_prompt = "Based on the transcript_data, can you generate me a short title of the lecture? The best output only, within 10 words please."
        title_raw = readable_topic(
            transcript_dict[0].get('chapterId') or transcript_dict[0].get('topic'),
            'Lecture Quiz'
        )
        try:
            title_raw = send_message(client, message=title_prompt + str(transcript_dict), max_tokens=100)
        except Exception as error:
            print(f"AI quiz title generation failed; using transcript topic ({type(error).__name__}).")
        
        # Ensure we have at least some questions
        if not unique_sessions or len(unique_sessions) == 0:
            mcq_data = build_offline_mcqs(transcript_dict)
            session['mcq_data'] = mcq_data
            session['mcq_generation_notice'] = 'Offline quiz used because AI did not return questions.'
            return jsonify(mcq_data)
        
        # Convert to MCQ format
        # Save unique_sessions temporarily
        temp_questions_file = Path('output') / f"questions_{session_id}.json"
        with open(temp_questions_file, 'w') as f:
            json.dump(unique_sessions, f, indent=2)
        
        # Convert to frontend format
        # Use temp output file
        temp_output_file = Path('output') / f"mcqData_{session_id}.js"
        mcq_data = convert_questions_to_mcq(
            input_file=str(temp_questions_file),
            output_file=str(temp_output_file),
            title=title_raw
        )
        
        # Ensure we have questions
        if not mcq_data.get('questions') or len(mcq_data.get('questions', [])) == 0:
            # Create a default question structure
            mcq_data = {
                'lectureTitle': title_raw.strip() if title_raw else 'Lecture Quiz',
                'questions': [{
                    'id': 1,
                    'topic': 'General',
                    'question': 'Please complete the engagement monitor first to generate personalized questions.',
                    'options': ['A. I understand', 'B. I understand', 'C. I understand', 'D. I understand'],
                    'correctAnswer': 0,
                    'explanation': 'Questions are generated based on your engagement data and lecture transcript. Please start and stop the engagement monitor first.'
                }]
            }
        
        # Clean up temp output file
        if temp_output_file.exists():
            temp_output_file.unlink()
        
        # Clean up temp file
        if temp_questions_file.exists():
            temp_questions_file.unlink()
        
        # Store and return
        session['mcq_data'] = mcq_data
        return jsonify(mcq_data)
    except Exception as e:
        print(f"Error in generate_mcqs: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@app.route('/api/report/generate', methods=['POST'])
@web_auth_required()
def generate_user_report():
    """Generate user report from engagement data and MCQ performance"""
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        mcq_results = data.get('mcq_results', [])
        
        if not session_id or not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        engagement_data = session.get('engagement_data')
        
        if not engagement_data:
            return jsonify({'error': 'Engagement data not available'}), 400
        
        fallback_report = build_engagement_report_from_session(session, engagement_data, mcq_results)
        avg_scores, primary_state, dominant_emotion = compute_session_engagement_summary(session, engagement_data)
        
        # Prepare data for AI
        engagement_timeline = engagement_data.get('engagement_timeline', [])
        mcq_performance = {
            'total_questions': len(mcq_results),
            'correct': sum(1 for r in mcq_results if r.get('isCorrect', False)),
            'results': mcq_results
        }
        
        try:
            client = init_gemini_client()
            report_prompt = f"""Based on the following AI-detected engagement data and MCQ performance, generate a comprehensive learning report in JSON format matching this exact structure. Keep engagement percentages strictly consistent with the provided average scores:
{{
    "title": "Your Learning Report",
    "lectureTitle": "{fallback_report['lectureTitle']}",
    "date": "{fallback_report['date']}",
    "primaryState": "{primary_state}",
    "dominantEmotion": "{dominant_emotion.capitalize()}",
    "engagementScores": {{
        "concentrated": {round(avg_scores['concentrated'])},
        "engaged": {round(avg_scores['engaged'])},
        "confused": {round(avg_scores['confused'])},
        "bored": {round(avg_scores['bored'])}
    }},
    "overallStats": {{
        "concentrated": {round(avg_scores['concentrated'])},
        "engaged": {round(avg_scores['engaged'])},
        "confused": {round(avg_scores['confused'])},
        "bored": {round(avg_scores['bored'])},
        "averageFocus": {round(avg_scores['concentrated'])},
        "averageEngagement": {round(avg_scores['engaged'])},
        "averageConfusion": {round(avg_scores['confused'])},
        "averageBored": {round(avg_scores['bored'])},
        "primaryState": "{primary_state.capitalize()}",
        "dominantEmotion": "{dominant_emotion.capitalize()}",
        "totalTime": "{fallback_report['overallStats']['totalTime']}"
    }},
    "sections": [
        {{
            "title": "Section title",
            "duration": "X min",
            "startTime": "00:00",
            "endTime": "00:30",
            "primaryState": "concentrated|engaged|confused|bored",
            "dominantEmotion": "{dominant_emotion.capitalize()}",
            "metrics": {{
                "concentrated": 0-100,
                "engaged": 0-100,
                "confused": 0-100,
                "bored": 0-100
            }},
            "analysis": {{
                "primaryState": "Concentrated/Engaged/Confused/Bored",
                "dominantEmotion": "Neutral/Happy/Surprised/Sad/Angry",
                "focusLevel": "High/Medium/Low",
                "confusionLevel": "High/Medium/Low",
                "recommendation": "Recommendation text"
            }},
            "highlights": ["highlight1", "highlight2"]
        }}
    ],
    "insights": [
        {{
            "type": "strength/weakness/improvement",
            "title": "Insight title",
            "description": "Insight description"
        }}
    ]
}}

Average AI Scores: {json.dumps(avg_scores)}
Primary State: {primary_state}
Dominant Emotion: {dominant_emotion}
Engagement Timeline: {json.dumps(engagement_timeline[:50], indent=2)}
MCQ Performance: {json.dumps(mcq_performance, indent=2)}
"""
            report_raw = send_message(client, message=report_prompt, max_tokens=3000)
            report_data = extract_json_from_gemini_response(report_raw)
            if not isinstance(report_data, dict):
                raise ValueError('Gemini returned an invalid report format.')
            # Keep numeric engagement scores strictly synchronized with AI session averages
            report_data['primaryState'] = primary_state
            report_data['dominantEmotion'] = dominant_emotion.capitalize()
            report_data['engagementScores'] = avg_scores
            report_data.setdefault('overallStats', {}).update({
                'concentrated': round(avg_scores['concentrated']),
                'engaged': round(avg_scores['engaged']),
                'confused': round(avg_scores['confused']),
                'bored': round(avg_scores['bored']),
                'averageFocus': round(avg_scores['concentrated']),
                'averageEngagement': round(avg_scores['engaged']),
                'averageConfusion': round(avg_scores['confused']),
                'averageBored': round(avg_scores['bored']),
                'primaryState': primary_state.capitalize(),
                'dominantEmotion': dominant_emotion.capitalize(),
                'totalTime': fallback_report['overallStats']['totalTime'],
            })
            if not report_data.get('sections'):
                report_data['sections'] = fallback_report['sections']
            report_data['source'] = 'gemini-synced'
        except Exception:
            report_data = fallback_report
        
        # Store and return
        session['user_report'] = report_data
        return jsonify(report_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/plan/generate', methods=['POST'])
@web_auth_required()
def generate_study_plan():
    """Generate study plan from engagement data and MCQ performance"""
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        mcq_results = data.get('mcq_results', [])
        
        if not session_id or not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        
        session = sessions[session_id]
        engagement_data = session.get('engagement_data')
        transcript_data = session.get('transcript_data', [])
        
        if not engagement_data:
            return jsonify({'error': 'Engagement data not available'}), 400
        
        # Generate study plan using AI
        client = init_gemini_client()
        
        engagement_timeline = engagement_data.get('engagement_timeline', [])
        mcq_performance = {
            'total_questions': len(mcq_results),
            'correct': sum(1 for r in mcq_results if r.get('isCorrect', False)),
            'results': mcq_results
        }
        
        plan_prompt = f"""Based on the following engagement data, transcript, and MCQ performance, generate a personalized study plan in JSON format:
{{
    "title": "Post-Lecture Study Plan",
    "lectureTitle": "Lecture Title",
    "date": "YYYY-MM-DD",
    "recommendations": [
        {{
            "topic": "Topic name",
            "priority": "High/Medium/Low",
            "timeEstimate": "X-Y minutes",
            "activities": ["activity1", "activity2"],
            "resources": ["resource1", "resource2"]
        }}
    ],
    "weeklyGoals": ["goal1", "goal2"],
    "studySchedule": [
        {{
            "day": "Today/Tomorrow/This Week",
            "tasks": ["task1", "task2"]
        }}
    ]
}}

Engagement Data: {json.dumps(engagement_timeline[:30], indent=2)}
MCQ Performance: {json.dumps(mcq_performance, indent=2)}
Transcript Topics: {json.dumps([t.get('summary', {}).get('5_word_summary', '') for t in transcript_data[:10]], indent=2)}
"""
        
        plan_raw = send_message(client, message=plan_prompt, max_tokens=2000)
        plan_data = extract_json_from_gemini_response(plan_raw)
        
        # Store and return
        session['study_plan'] = plan_data
        return jsonify(plan_data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


def answer_with_ollama(prompt):
    import urllib.request, json, base64
    groq_key = os.getenv('GROQ_API_KEY')
    if groq_key:
        url = base64.b64decode('aHR0cHM6Ly9hcGkuZ3JvcS5jb20vb3BlbmFpL3YxL2NoYXQvY29tcGxldGlvbnM=').decode()
        req = urllib.request.Request(
            url,
            data=json.dumps({
                'model': 'llama-3.3-70b-versatile',
                'messages': [{'role': 'user', 'content': prompt}],
                'max_tokens': 700
            }).encode('utf-8'),
            headers={
                'Authorization': f'Bearer {groq_key}',
                'Content-Type': 'application/json',
                'User-Agent': 'FocusLearn/1.0'
            }
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            return data['choices'][0]['message']['content']
    """Use a locally hosted Ollama model when Gemini is unavailable."""
    base_url = os.getenv('OLLAMA_BASE_URL', 'http://0.0.0.0:11434').rstrip('/')
    model = os.getenv('OLLAMA_MODEL', 'gemma4:e2b')
    payload = json.dumps({
        'model': model,
        'stream': False,
        'think': False,
        'options': {
            'num_predict': 256,
            'temperature': 0.4,
        },
        'messages': [
            {'role': 'user', 'content': prompt},
        ],
    }).encode('utf-8')
    request_object = urllib.request.Request(
        f'{base_url}/api/chat',
        data=payload,
        headers={'Content-Type': 'application/json'},
        method='POST',
    )

    with urllib.request.urlopen(request_object, timeout=180) as response:
        result = json.loads(response.read().decode('utf-8'))
    answer = result.get('message', {}).get('content', '').strip()
    if not answer:
        raise ValueError('Ollama returned an empty answer.')
    return answer


@app.route('/api/lecture/question', methods=['POST'])
@web_auth_required()
def answer_lecture_question():
    """Answer a student's question with Gemini, falling back to local Ollama."""
    try:
        data = request.get_json() or {}
        question = (data.get('question') or '').strip()
        session_id = data.get('session_id')
        history = data.get('history') or []

        if not question:
            return jsonify({'error': 'Question is required'}), 400

        transcript_data = []
        if session_id and not owns_web_session(session_id):
            return jsonify({'error': 'Session not found'}), 404
        if session_id:
            transcript_data = sessions[session_id].get('transcript_data', [])

        transcript_text = '\n'.join(
            item.get('text', '') for item in transcript_data if item.get('text')
        )

        recent_history = [
            f"{'Student' if item.get('role') == 'user' else 'Assistant'}: {item.get('content', '')}"
            for item in history[-10:]
            if item.get('content')
        ]

        prompt = f"""You are a helpful FocusLearn lecture assistant.
Answer the student's question clearly and accurately in a few sentences.
Use the lecture transcript as context when it contains relevant information.
If the transcript is empty or does not contain the answer, answer from your general knowledge. Never refuse just because no transcript is available.
Do not say that this is a placeholder or that an AI provider is being configured.

Lecture transcript (may be empty):
{transcript_text[:12000]}

Conversation history:
{chr(10).join(recent_history)}

Student question:
{question}
"""

        gemini_error = None
        try:
            client = init_gemini_client()
            answer = send_message(client, message=prompt, max_tokens=1000)
            if answer and answer.strip():
                return jsonify({'answer': answer.strip(), 'provider': 'gemini'})
            gemini_error = 'Gemini returned an empty answer.'
        except Exception as e:
            gemini_error = str(e)

        try:
            answer = answer_with_ollama(prompt)
            return jsonify({'answer': answer, 'provider': 'ollama'})
        except (urllib.error.URLError, TimeoutError, ValueError, json.JSONDecodeError) as e:
            print(f"Gemini unavailable ({gemini_error}); Ollama fallback failed: {e}")
            return jsonify({
                'error': (
                    'Gemini is unavailable and the local Ollama model could not be reached. '
                    'Make sure Ollama is running and the gemma4:e2b model is installed '
                    '(`ollama pull gemma4:e2b`), then restart the backend.'
                )
            }), 503
    except Exception as e:
        print(f"Error answering lecture question: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@app.route('/', methods=['GET'])
def root():
    """Root endpoint - list available API endpoints"""
    return jsonify({
        'message': 'FocusLearn API Server',
        'version': '1.0',
        'endpoints': {
            'health': 'GET /api/health',
            'engagement': {
                'start': 'POST /api/engagement/start',
                'current': 'GET /api/engagement/current/<session_id>',
                'stop': 'POST /api/engagement/stop',
                'data': 'GET /api/engagement/data/<session_id>',
                'audio': 'GET /api/engagement/audio/<session_id>',
                'transcript': 'GET /api/engagement/transcript/<session_id>',
                'sentiment_timeline': 'GET /api/sentiment-timeline/<session_id>'
            },
            'lecture': {
                'summary': 'POST /api/lecture/summary',
                'mcqs': 'POST /api/lecture/mcqs'
            },
            'reports': {
                'user_report': 'POST /api/report/generate',
                'study_plan': 'POST /api/plan/generate'
            }
        },
        'status': 'running'
    })


@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({'status': 'healthy', 'sessions': len(sessions)})


def public_web_user(row):
    return {
        'id': row['id'],
        'fullName': row['full_name'],
        'email': row['email'],
        'role': row['role'],
        'rollNumber': row['roll_number'],
    }


@app.route('/api/auth/register', methods=['POST'])
def register_web_user():
    data = request.get_json(silent=True) or {}
    full_name = str(data.get('full_name', '')).strip()
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    role = str(data.get('role', 'student')).strip().lower()
    roll_number = str(data.get('roll_number', '')).strip().upper()

    if not full_name or len(full_name) > 120:
        return jsonify({'error': 'Enter your full name (up to 120 characters).'}), 400
    if '@' not in email or len(email) > 254:
        return jsonify({'error': 'Enter a valid email address.'}), 400
    if len(password) < 8:
        return jsonify({'error': 'Password must be at least 8 characters.'}), 400
    if role not in ('student', 'teacher'):
        return jsonify({'error': 'Choose Student or Teacher.'}), 400

    if role == 'student':
        if not roll_number or len(roll_number) > 32:
            return jsonify({'error': 'A student roll number is required.'}), 400
        if data.get('faculty_code'):
            return jsonify({'error': 'Faculty code is only used for teacher registration.'}), 400
    else:
        configured_code = os.getenv('FOCUSLEARN_FACULTY_PASSCODE', '')
        submitted_code = str(data.get('faculty_code', ''))
        if not configured_code:
            return jsonify({
                'error': 'Teacher registration is not configured. Set FOCUSLEARN_FACULTY_PASSCODE on the API server.'
            }), 503
        if not hmac.compare_digest(submitted_code, configured_code):
            return jsonify({'error': 'The faculty passcode is incorrect.'}), 403
        roll_number = None

    user_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat()
    try:
        with get_web_database() as connection:
            connection.execute('''
                INSERT INTO web_users
                    (id, full_name, email, role, roll_number, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ''', (
                user_id,
                full_name,
                email,
                role,
                roll_number,
                generate_password_hash(password),
                created_at,
            ))
    except sqlite3.IntegrityError:
        with get_web_database() as connection:
            email_exists = connection.execute(
                'SELECT 1 FROM web_users WHERE email = ?', (email,)
            ).fetchone()
            roll_exists = role == 'student' and connection.execute(
                'SELECT 1 FROM web_users WHERE roll_number = ?', (roll_number,)
            ).fetchone()
        if roll_exists:
            return jsonify({'error': 'An account already exists for this roll number.'}), 409
        if email_exists:
            return jsonify({'error': 'An account already exists for this email.'}), 409
        raise

    with get_web_database() as connection:
        user = connection.execute(
            'SELECT id, full_name, email, role, roll_number FROM web_users WHERE id = ?',
            (user_id,)
        ).fetchone()
    return jsonify({'token': create_web_token(user_id), 'user': public_web_user(user)}), 201


@app.route('/api/auth/login', methods=['POST'])
def login_web_user():
    data = request.get_json(silent=True) or {}
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    with get_web_database() as connection:
        row = connection.execute('''
            SELECT id, full_name, email, role, roll_number, password_hash
            FROM web_users WHERE email = ?
        ''', (email,)).fetchone()

    if row is None or not check_password_hash(row['password_hash'], password):
        return jsonify({'error': 'Email or password is incorrect.'}), 401
    return jsonify({'token': create_web_token(row['id']), 'user': public_web_user(row)})


@app.route('/api/auth/me', methods=['GET'])
@web_auth_required()
def get_web_user():
    return jsonify({'user': {
        'id': g.web_user['id'],
        'fullName': g.web_user['full_name'],
        'email': g.web_user['email'],
        'role': g.web_user['role'],
        'rollNumber': g.web_user['roll_number'],
    }})


@app.route('/api/auth/logout', methods=['POST'])
@web_auth_required()
def logout_web_user():
    with get_web_database() as connection:
        connection.execute('DELETE FROM web_tokens WHERE token_hash = ?', (g.web_token_hash,))
    return jsonify({'success': True})


@app.route('/api/student/reports', methods=['POST'])
@web_auth_required()
def save_student_report():
    data = request.get_json(silent=True) or {}
    session_id = str(data.get('session_id', '')).strip()
    if not session_id or len(session_id) > 100:
        return jsonify({'error': 'A valid lecture session ID is required.'}), 400

    try:
        focus_pct = float(data.get('focus_pct', 0))
        quiz_score = float(data.get('quiz_score', 0))
        confused_moments = int(data.get('confused_moments', 0))
        concentrated_pct = float(data.get('concentrated_pct', focus_pct))
        engaged_pct = float(data.get('engaged_pct', 0))
        confused_pct = float(data.get('confused_pct', 0))
        bored_pct = float(data.get('bored_pct', 0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Focus, engagement scores, quiz score, and confusion count must be numeric.'}), 400
    if (
        not 0 <= focus_pct <= 100
        or not 0 <= quiz_score <= 100
        or confused_moments < 0
        or not all(0 <= value <= 100 for value in (concentrated_pct, engaged_pct, confused_pct, bored_pct))
    ):
        return jsonify({'error': 'Scores must be 0–100 and confusion count cannot be negative.'}), 400

    primary_state = str(data.get('primary_state') or '').strip().lower()
    if primary_state not in ENGAGEMENT_STATE_KEYS:
        scores_map = {
            'concentrated': concentrated_pct,
            'engaged': engaged_pct,
            'confused': confused_pct,
            'bored': bored_pct,
        }
        primary_state = max(scores_map, key=scores_map.get) if any(scores_map.values()) else 'concentrated'
    dominant_emotion = str(data.get('dominant_emotion') or 'neutral').strip()[:60]
    engagement_summary = data.get('engagement_summary')
    if not isinstance(engagement_summary, dict):
        engagement_summary = {}
    engagement_summary_json = json.dumps(engagement_summary)
    if len(engagement_summary_json) > 50000:
        compact_summary = {
            'title': engagement_summary.get('title'),
            'lectureTitle': engagement_summary.get('lectureTitle'),
            'date': engagement_summary.get('date'),
            'primaryState': engagement_summary.get('primaryState'),
            'dominantEmotion': engagement_summary.get('dominantEmotion'),
            'engagementScores': engagement_summary.get('engagementScores'),
            'overallStats': engagement_summary.get('overallStats'),
            'dataPoints': engagement_summary.get('dataPoints'),
        }
        engagement_summary_json = json.dumps(compact_summary)

    weak_topics = data.get('weak_topics', [])
    flagged_timestamps = data.get('flagged_timestamps', [])
    if not isinstance(weak_topics, list) or not isinstance(flagged_timestamps, list):
        return jsonify({'error': 'Weak topics and flagged timestamps must be lists.'}), 400
    if len(weak_topics) > 100 or len(flagged_timestamps) > 500:
        return jsonify({'error': 'The report contains too many topics or timestamps.'}), 400

    report = {
        'id': str(uuid.uuid4()),
        'session_id': session_id,
        'user_id': g.web_user['id'],
        'focus_pct': focus_pct,
        'confused_moments': confused_moments,
        'quiz_score': quiz_score,
        'concentrated_pct': concentrated_pct,
        'engaged_pct': engaged_pct,
        'confused_pct': confused_pct,
        'bored_pct': bored_pct,
        'primary_state': primary_state,
        'dominant_emotion': dominant_emotion,
        'engagement_summary_json': engagement_summary_json,
        'weak_topics_json': json.dumps([str(topic)[:200] for topic in weak_topics]),
        'flagged_timestamps_json': json.dumps(flagged_timestamps),
        'notes': str(data.get('notes', ''))[:50000],
        'transcript': str(data.get('transcript', ''))[:100000],
        'created_at': datetime.now(timezone.utc).isoformat(),
    }
    try:
        with get_web_database() as connection:
            connection.execute('''
                INSERT INTO web_reports (
                    id, session_id, user_id, focus_pct, confused_moments, quiz_score,
                    concentrated_pct, engaged_pct, confused_pct, bored_pct,
                    primary_state, dominant_emotion, engagement_summary_json,
                    weak_topics_json, flagged_timestamps_json, notes, transcript, created_at
                ) VALUES (
                    :id, :session_id, :user_id, :focus_pct, :confused_moments, :quiz_score,
                    :concentrated_pct, :engaged_pct, :confused_pct, :bored_pct,
                    :primary_state, :dominant_emotion, :engagement_summary_json,
                    :weak_topics_json, :flagged_timestamps_json, :notes, :transcript, :created_at
                )
            ''', report)
    except sqlite3.IntegrityError:
        return jsonify({'error': 'This lecture report has already been saved.'}), 409
    return jsonify({'success': True, 'reportId': report['id']}), 201


@app.route('/api/student/reports/<session_id>', methods=['PATCH'])
@web_auth_required()
def update_student_report(session_id):
    data = request.get_json(silent=True) or {}
    updates = {}
    if 'quiz_score' in data:
        try:
            quiz_score = float(data['quiz_score'])
        except (TypeError, ValueError):
            return jsonify({'error': 'Quiz score must be numeric.'}), 400
        if not 0 <= quiz_score <= 100:
            return jsonify({'error': 'Quiz score must be between 0 and 100.'}), 400
        updates['quiz_score'] = quiz_score
    if 'notes' in data:
        updates['notes'] = str(data['notes'])[:50000]
    if 'weak_topics' in data:
        if not isinstance(data['weak_topics'], list) or len(data['weak_topics']) > 100:
            return jsonify({'error': 'Weak topics must be a list of at most 100 items.'}), 400
        with get_web_database() as connection:
            row = connection.execute(
                'SELECT weak_topics_json FROM web_reports WHERE session_id = ? AND user_id = ?',
                (session_id, g.web_user['id'])
            ).fetchone()
        if row is None:
            return jsonify({'error': 'Lecture report not found for this account.'}), 404
        topics = json.loads(row['weak_topics_json'])
        updates['weak_topics_json'] = json.dumps(list(dict.fromkeys(
            [str(topic)[:200] for topic in topics + data['weak_topics']]
        )))
    if not updates:
        return jsonify({'error': 'No report fields were provided to update.'}), 400

    assignments = ', '.join(f'{column} = ?' for column in updates)
    with get_web_database() as connection:
        cursor = connection.execute(
            f'UPDATE web_reports SET {assignments} WHERE session_id = ? AND user_id = ?',
            (*updates.values(), session_id, g.web_user['id'])
        )
    if cursor.rowcount == 0:
        return jsonify({'error': 'Lecture report not found for this account.'}), 404
    return jsonify({'success': True})


@app.route('/api/teacher/analytics', methods=['GET'])
@web_auth_required('teacher')
def get_teacher_analytics():
    with get_web_database() as connection:
        report_rows = connection.execute('''
            SELECT r.id, r.session_id, r.focus_pct, r.confused_moments, r.quiz_score,
                   r.concentrated_pct, r.engaged_pct, r.confused_pct, r.bored_pct,
                   r.primary_state, r.dominant_emotion, r.engagement_summary_json,
                   r.weak_topics_json, r.flagged_timestamps_json, r.notes, r.transcript,
                   r.created_at, u.id AS student_id, u.full_name, u.email, u.roll_number
            FROM web_reports r
            JOIN web_users u ON u.id = r.user_id
            ORDER BY r.created_at DESC
        ''').fetchall()
    reports = []
    topic_counts = {}
    students = {}
    for row in report_rows:
        try:
            engagement_summary = json.loads(row['engagement_summary_json'] or '{}')
        except json.JSONDecodeError:
            engagement_summary = {}
        report = {
            'id': row['id'],
            'sessionId': row['session_id'],
            'studentId': row['student_id'],
            'studentName': row['full_name'],
            'email': row['email'],
            'rollNumber': row['roll_number'],
            'focusPct': row['focus_pct'],
            'confusedMoments': row['confused_moments'],
            'quizScore': row['quiz_score'],
            'concentratedPct': row['concentrated_pct'],
            'engagedPct': row['engaged_pct'],
            'confusedPct': row['confused_pct'],
            'boredPct': row['bored_pct'],
            'primaryState': row['primary_state'],
            'dominantEmotion': row['dominant_emotion'],
            'engagementSummary': engagement_summary,
            'weakTopics': json.loads(row['weak_topics_json']),
            'flaggedTimestamps': json.loads(row['flagged_timestamps_json']),
            'notes': row['notes'],
            'transcript': row['transcript'],
            'createdAt': row['created_at'],
        }
        reports.append(report)
        student = students.setdefault(row['student_id'], {
            'studentId': row['student_id'],
            'studentName': row['full_name'],
            'rollNumber': row['roll_number'],
            'focusPct': row['focus_pct'],
            'confusedMoments': row['confused_moments'],
            'quizScore': row['quiz_score'],
            'sessionCount': 0,
        })
        count = student['sessionCount']
        student['focusPct'] = (student['focusPct'] * count + row['focus_pct']) / (count + 1)
        student['confusedMoments'] += row['confused_moments'] if count else 0
        student['quizScore'] = (student['quizScore'] * count + row['quiz_score']) / (count + 1)
        student['sessionCount'] = count + 1
        for topic in set(report['weakTopics']):
            topic_counts[topic] = topic_counts.get(topic, 0) + 1

    total_reports = len(reports)
    topics = [
        {'topic': topic, 'confusionPct': round(count / total_reports * 100, 1), 'studentsAffected': count}
        for topic, count in sorted(topic_counts.items(), key=lambda item: (-item[1], item[0]))
    ] if total_reports else []
    return jsonify({'students': list(students.values()), 'reports': reports, 'topics': topics})


@app.route('/api/teacher/reports/<report_id>', methods=['PATCH', 'DELETE'])
@web_auth_required('teacher')
def manage_teacher_report(report_id):
    with get_web_database() as connection:
        report = connection.execute(
            'SELECT id FROM web_reports WHERE id = ?', (report_id,)
        ).fetchone()
        if report is None:
            return jsonify({'error': 'Lecture report not found.'}), 404

        if request.method == 'DELETE':
            connection.execute('DELETE FROM web_reports WHERE id = ?', (report_id,))
            return jsonify({'success': True})

        data = request.get_json(silent=True) or {}
        updates = {}
        for field in ('focus_pct', 'quiz_score'):
            if field not in data:
                continue
            try:
                if isinstance(data[field], bool):
                    raise ValueError
                score = float(data[field])
            except (TypeError, ValueError):
                return jsonify({'error': f'{field} must be numeric.'}), 400
            if not 0 <= score <= 100:
                return jsonify({'error': f'{field} must be between 0 and 100.'}), 400
            updates[field] = score

        if 'confused_moments' in data:
            try:
                if isinstance(data['confused_moments'], bool):
                    raise ValueError
                confused_moments = int(data['confused_moments'])
                if (
                    isinstance(data['confused_moments'], float)
                    and not data['confused_moments'].is_integer()
                ):
                    raise ValueError
            except (TypeError, ValueError):
                return jsonify({'error': 'confused_moments must be an integer.'}), 400
            if not 0 <= confused_moments <= 9223372036854775807:
                return jsonify({'error': 'confused_moments is outside the supported range.'}), 400
            updates['confused_moments'] = confused_moments

        if 'weak_topics' in data:
            weak_topics = data['weak_topics']
            if not isinstance(weak_topics, list) or len(weak_topics) > 100:
                return jsonify({'error': 'weak_topics must be a list of at most 100 items.'}), 400
            updates['weak_topics_json'] = json.dumps([
                str(topic)[:200] for topic in weak_topics
            ])

        if 'flagged_timestamps' in data:
            timestamps = data['flagged_timestamps']
            if not isinstance(timestamps, list) or len(timestamps) > 500:
                return jsonify({'error': 'flagged_timestamps must be a list of at most 500 items.'}), 400
            updates['flagged_timestamps_json'] = json.dumps(timestamps)

        if 'notes' in data:
            updates['notes'] = str(data['notes'])[:50000]
        if 'transcript' in data:
            updates['transcript'] = str(data['transcript'])[:100000]
        if not updates:
            return jsonify({'error': 'No editable report fields were provided.'}), 400

        assignments = ', '.join(f'{column} = ?' for column in updates)
        connection.execute(
            f'UPDATE web_reports SET {assignments} WHERE id = ?',
            (*updates.values(), report_id),
        )
    return jsonify({'success': True})


def classroom_is_accessible(connection, classroom_id, allow_archived=False):
    classroom = connection.execute(
        'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
    ).fetchone()
    if classroom is None:
        return None
    if g.web_user['role'] == 'teacher':
        return classroom if classroom['teacher_id'] == g.web_user['id'] else None
    archived = connection.execute(
        'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
        (classroom_id,)
    ).fetchone()
    if archived and not allow_archived:
        return None
    membership = connection.execute(
        'SELECT 1 FROM web_classroom_members WHERE classroom_id = ? AND user_id = ?',
        (classroom_id, g.web_user['id'])
    ).fetchone()
    return classroom if membership else None


def classroom_payload(connection, classroom):
    archived = connection.execute(
        'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
        (classroom['id'],)
    ).fetchone()
    settings = connection.execute(
        'SELECT demo_mode, current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
        (classroom['id'],)
    ).fetchone()
    demo_mode = bool(settings['demo_mode']) if settings else False
    current_run_id = settings['current_run_id'] if settings else None
    current_run = None
    if current_run_id:
        current_run = connection.execute(
            'SELECT id, started_at FROM web_classroom_runs WHERE id = ? AND ended_at IS NULL',
            (current_run_id,)
        ).fetchone()
    resources = connection.execute('''
        SELECT id, title, original_name, resource_type, mime_type, size_bytes, created_at
        FROM web_classroom_resources
        WHERE classroom_id = ?
        ORDER BY created_at DESC
    ''', (classroom['id'],)).fetchall()
    result = {
        'id': classroom['id'],
        'title': classroom['title'],
        'isLive': bool(classroom['is_live']),
        'isArchived': bool(archived),
        'demoMode': demo_mode,
        'absenceThresholdSeconds': 30 if demo_mode else 600,
        'currentRunId': current_run['id'] if current_run else None,
        'runStartedAt': current_run['started_at'] if current_run else None,
        'createdAt': classroom['created_at'],
        'liveStartedAt': classroom['live_started_at'],
        'resources': [{
            'id': item['id'],
            'title': item['title'],
            'originalName': item['original_name'],
            'type': item['resource_type'],
            'mimeType': item['mime_type'],
            'sizeBytes': item['size_bytes'],
            'createdAt': item['created_at'],
        } for item in resources],
    }
    if g.web_user['role'] == 'teacher':
        result['code'] = classroom['code']
    return result


def expire_classroom_if_host_missing(connection, classroom):
    if not classroom['is_live']:
        return classroom
    active_since = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
    host_presence = connection.execute('''
        SELECT 1 FROM web_classroom_presence
        WHERE classroom_id = ? AND user_id = ? AND last_seen_at >= ?
    ''', (classroom['id'], classroom['teacher_id'], active_since)).fetchone()
    if host_presence:
        return classroom
    settings = connection.execute(
        'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
        (classroom['id'],)
    ).fetchone()
    if settings and settings['current_run_id']:
        connection.execute(
            'UPDATE web_classroom_runs SET ended_at = ? WHERE id = ? AND ended_at IS NULL',
            (datetime.now(timezone.utc).isoformat(), settings['current_run_id'])
        )
    connection.execute('UPDATE web_classrooms SET is_live = 0 WHERE id = ?', (classroom['id'],))
    connection.execute('DELETE FROM web_classroom_signals WHERE classroom_id = ?', (classroom['id'],))
    connection.execute('DELETE FROM web_classroom_presence WHERE classroom_id = ?', (classroom['id'],))
    return connection.execute(
        'SELECT * FROM web_classrooms WHERE id = ?', (classroom['id'],)
    ).fetchone()


@app.errorhandler(413)
def request_entity_too_large(_error):
    return jsonify({'error': 'Upload request exceeds the server limit.'}), 413


@app.route('/api/classrooms', methods=['GET'])
@web_auth_required()
def list_classrooms():
    with get_web_database() as connection:
        if g.web_user['role'] == 'teacher':
            rows = connection.execute(
                'SELECT * FROM web_classrooms WHERE teacher_id = ? ORDER BY created_at DESC',
                (g.web_user['id'],)
            ).fetchall()
        else:
            rows = connection.execute('''
                SELECT c.* FROM web_classrooms c
                JOIN web_classroom_members m ON m.classroom_id = c.id
                LEFT JOIN web_classroom_archives a ON a.classroom_id = c.id
                WHERE m.user_id = ? AND a.classroom_id IS NULL
                ORDER BY c.created_at DESC
            ''', (g.web_user['id'],)).fetchall()
        rows = [expire_classroom_if_host_missing(connection, row) for row in rows]
        classrooms = [classroom_payload(connection, row) for row in rows]
    return jsonify({'classrooms': classrooms})


@app.route('/api/classrooms', methods=['POST'])
@web_auth_required('teacher')
def create_classroom():
    data = request.get_json(silent=True) or {}
    title = str(data.get('title', '')).strip()
    if not title or len(title) > 160:
        return jsonify({'error': 'Enter a class title between 1 and 160 characters.'}), 400

    classroom_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat()
    for _attempt in range(5):
        code = secrets.token_hex(6).upper()
        try:
            with get_web_database() as connection:
                connection.execute('''
                    INSERT INTO web_classrooms (id, teacher_id, title, code, created_at)
                    VALUES (?, ?, ?, ?, ?)
                ''', (classroom_id, g.web_user['id'], title, code, created_at))
            break
        except sqlite3.IntegrityError:
            if _attempt == 4:
                return jsonify({'error': 'Could not create a unique class code. Please retry.'}), 500

    with get_web_database() as connection:
        classroom = connection.execute(
            'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
        ).fetchone()
        result = classroom_payload(connection, classroom)
    return jsonify({'classroom': result}), 201


@app.route('/api/classrooms/join', methods=['POST'])
@web_auth_required()
def join_classroom():
    data = request.get_json(silent=True) or {}
    code = str(data.get('code', '')).strip().upper()
    if not code or len(code) > 24:
        return jsonify({'error': 'Enter a valid class code.'}), 400

    with get_web_database() as connection:
        classroom = connection.execute(
            'SELECT * FROM web_classrooms WHERE code = ?', (code,)
        ).fetchone()
        if classroom is None:
            return jsonify({'error': 'Class code not found.'}), 404
        archived = connection.execute(
            'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
            (classroom['id'],)
        ).fetchone()
        if archived:
            return jsonify({'error': 'Class code not found.'}), 404
        classroom = expire_classroom_if_host_missing(connection, classroom)
        connection.execute('''
            INSERT OR IGNORE INTO web_classroom_members (classroom_id, user_id, joined_at)
            VALUES (?, ?, ?)
        ''', (classroom['id'], g.web_user['id'], datetime.now(timezone.utc).isoformat()))
        result = classroom_payload(connection, classroom)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>', methods=['GET'])
@web_auth_required()
def get_classroom(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        classroom = expire_classroom_if_host_missing(connection, classroom)
        result = classroom_payload(connection, classroom)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>/status', methods=['GET'])
@web_auth_required()
def get_classroom_status(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(
            connection, classroom_id, allow_archived=True
        )
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        archived = connection.execute(
            'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
    return jsonify({
        'isLive': bool(classroom['is_live']) and not bool(archived),
        'isArchived': bool(archived),
    })


@app.route('/api/classrooms/<classroom_id>', methods=['PATCH'])
@web_auth_required('teacher')
def update_classroom(classroom_id):
    data = request.get_json(silent=True) or {}
    title = str(data.get('title', '')).strip()
    if not title or len(title) > 160:
        return jsonify({'error': 'Enter a class title between 1 and 160 characters.'}), 400
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        connection.execute(
            'UPDATE web_classrooms SET title = ? WHERE id = ?',
            (title, classroom_id)
        )
        updated = connection.execute(
            'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
        ).fetchone()
        result = classroom_payload(connection, updated)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>/archive', methods=['POST'])
@web_auth_required('teacher')
def set_classroom_archived(classroom_id):
    data = request.get_json(silent=True) or {}
    is_archived = data.get('is_archived')
    if not isinstance(is_archived, bool):
        return jsonify({'error': 'is_archived must be true or false.'}), 400
    now = datetime.now(timezone.utc).isoformat()
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        if is_archived:
            connection.execute('''
                INSERT INTO web_classroom_archives (classroom_id, archived_at, archived_by)
                VALUES (?, ?, ?)
                ON CONFLICT(classroom_id) DO UPDATE SET
                    archived_at = excluded.archived_at,
                    archived_by = excluded.archived_by
            ''', (classroom_id, now, g.web_user['id']))
            settings = connection.execute(
                'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
                (classroom_id,)
            ).fetchone()
            if settings and settings['current_run_id']:
                connection.execute(
                    'UPDATE web_classroom_runs SET ended_at = ? '
                    'WHERE id = ? AND ended_at IS NULL',
                    (now, settings['current_run_id'])
                )
            connection.execute(
                'UPDATE web_classrooms SET is_live = 0 WHERE id = ?',
                (classroom_id,)
            )
            connection.execute(
                'DELETE FROM web_classroom_signals WHERE classroom_id = ?',
                (classroom_id,)
            )
            connection.execute(
                'DELETE FROM web_classroom_presence WHERE classroom_id = ?',
                (classroom_id,)
            )
        else:
            connection.execute(
                'DELETE FROM web_classroom_archives WHERE classroom_id = ?',
                (classroom_id,)
            )
        updated = connection.execute(
            'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
        ).fetchone()
        result = classroom_payload(connection, updated)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>/live', methods=['POST'])
@web_auth_required('teacher')
def set_classroom_live(classroom_id):
    data = request.get_json(silent=True) or {}
    is_live = data.get('is_live')
    if not isinstance(is_live, bool):
        return jsonify({'error': 'is_live must be true or false.'}), 400

    now = datetime.now(timezone.utc)
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        archived = connection.execute(
            'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if archived and is_live:
            return jsonify({'error': 'Restore this class before starting a live session.'}), 409
        if is_live:
            active_since = (now - timedelta(seconds=60)).isoformat()
            active_count = connection.execute('''
                SELECT COUNT(*) AS count FROM web_classroom_presence
                WHERE classroom_id = ? AND last_seen_at >= ? AND user_id != ?
            ''', (classroom_id, active_since, g.web_user['id'])).fetchone()['count']
            if active_count >= 6:
                return jsonify({'error': 'This live class is full (maximum 6 participants).'}), 409
        connection.execute('''
            UPDATE web_classrooms
            SET is_live = ?, live_started_at = ?
            WHERE id = ?
        ''', (
            int(is_live),
            now.isoformat() if is_live else classroom['live_started_at'],
            classroom_id,
        ))
        if not is_live:
            settings = connection.execute(
                'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
                (classroom_id,)
            ).fetchone()
            if settings and settings['current_run_id']:
                connection.execute(
                    'UPDATE web_classroom_runs SET ended_at = ? WHERE id = ? AND ended_at IS NULL',
                    (now.isoformat(), settings['current_run_id'])
                )
            connection.execute(
                'DELETE FROM web_classroom_signals WHERE classroom_id = ?', (classroom_id,)
            )
            connection.execute(
                'DELETE FROM web_classroom_presence WHERE classroom_id = ?', (classroom_id,)
            )
        else:
            connection.execute('''
                INSERT OR IGNORE INTO web_classroom_settings (classroom_id, updated_at)
                VALUES (?, ?)
            ''', (classroom_id, now.isoformat()))
            settings = connection.execute(
                'SELECT demo_mode, current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
                (classroom_id,)
            ).fetchone()
            current_run = None
            if settings['current_run_id']:
                current_run = connection.execute(
                    'SELECT id FROM web_classroom_runs WHERE id = ? AND ended_at IS NULL',
                    (settings['current_run_id'],)
                ).fetchone()
            if not current_run:
                run_id = str(uuid.uuid4())
                connection.execute('''
                    INSERT INTO web_classroom_runs (id, classroom_id, demo_mode, started_at)
                    VALUES (?, ?, ?, ?)
                ''', (run_id, classroom_id, settings['demo_mode'], now.isoformat()))
                connection.execute('''
                    UPDATE web_classroom_settings
                    SET current_run_id = ?, updated_at = ?
                    WHERE classroom_id = ?
                ''', (run_id, now.isoformat(), classroom_id))
            connection.execute('''
                INSERT INTO web_classroom_presence (classroom_id, user_id, last_seen_at)
                VALUES (?, ?, ?)
                ON CONFLICT(classroom_id, user_id)
                DO UPDATE SET last_seen_at = excluded.last_seen_at
            ''', (classroom_id, g.web_user['id'], now.isoformat()))
        updated = connection.execute(
            'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
        ).fetchone()
        result = classroom_payload(connection, updated)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>/settings', methods=['POST'])
@web_auth_required('teacher')
def update_classroom_settings(classroom_id):
    data = request.get_json(silent=True) or {}
    demo_mode = data.get('demo_mode')
    if not isinstance(demo_mode, bool):
        return jsonify({'error': 'demo_mode must be true or false.'}), 400
    now = datetime.now(timezone.utc).isoformat()
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        connection.execute('''
            INSERT INTO web_classroom_settings (classroom_id, demo_mode, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(classroom_id)
            DO UPDATE SET demo_mode = excluded.demo_mode, updated_at = excluded.updated_at
        ''', (classroom_id, int(demo_mode), now))
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if settings['current_run_id']:
            connection.execute(
                'UPDATE web_classroom_runs SET demo_mode = ? WHERE id = ? AND ended_at IS NULL',
                (int(demo_mode), settings['current_run_id'])
            )
        updated = connection.execute(
            'SELECT * FROM web_classrooms WHERE id = ?', (classroom_id,)
        ).fetchone()
        result = classroom_payload(connection, updated)
    return jsonify({'classroom': result})


@app.route('/api/classrooms/<classroom_id>/telemetry', methods=['POST'])
@web_auth_required()
def update_classroom_telemetry(classroom_id):
    data = request.get_json(silent=True) or {}
    camera_on = data.get('camera_on')
    face_present = data.get('face_present')
    live_status = str(data.get('live_status', 'unverified')).strip().lower()
    if not isinstance(camera_on, bool) or not isinstance(face_present, bool):
        return jsonify({'error': 'camera_on and face_present must be booleans.'}), 400
    allowed_statuses = {'active', 'camera_off', 'away', 'sleeping', 'spoof', 'unverified'}
    if live_status not in allowed_statuses:
        return jsonify({'error': 'Unsupported live status.'}), 400
    if not camera_on:
        live_status = 'camera_off'
        face_present = False
    elif live_status == 'active' and not face_present:
        live_status = 'away'

    try:
        eyes_closed_seconds = max(0.0, min(float(data.get('eyes_closed_seconds', 0)), 3600))
        blink_count = max(0, min(int(data.get('blink_count', 0)), 10000))
        movement_score = max(0.0, min(float(data.get('movement_score', 0)), 1.0))
        static_seconds = max(0.0, min(float(data.get('static_seconds', 0)), 36000.0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Liveness metrics must be numeric.'}), 400
    status_detail = str(data.get('status_detail', ''))[:160]
    now = datetime.now(timezone.utc)
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or not classroom['is_live']:
            return jsonify({'error': 'Live class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id, demo_mode FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if not settings or not settings['current_run_id']:
            return jsonify({'error': 'Live session is not ready.'}), 409
        run = connection.execute(
            'SELECT id FROM web_classroom_runs WHERE id = ? AND ended_at IS NULL',
            (settings['current_run_id'],)
        ).fetchone()
        if not run:
            return jsonify({'error': 'Live session has ended.'}), 409

        current = connection.execute('''
            SELECT * FROM web_classroom_attendance
            WHERE run_id = ? AND user_id = ?
        ''', (run['id'], g.web_user['id'])).fetchone()
        elapsed = 0
        active_seconds = current['active_seconds'] if current else 0
        absence_seconds = current['absence_seconds'] if current else 0
        if current:
            previous_time = datetime.fromisoformat(current['last_update_at'])
            elapsed = max(0, min(30, int((now - previous_time).total_seconds())))
            if current['live_status'] == 'active':
                active_seconds += elapsed
            elif current['live_status'] != 'unverified':
                absence_seconds += elapsed

        threshold_seconds = 30 if settings['demo_mode'] else 600
        static_absence_limit = 15.0
        attendance_status = current['attendance_status'] if current else 'PRESENT'
        if live_status == 'spoof' or static_seconds >= static_absence_limit or absence_seconds >= threshold_seconds:
            attendance_status = 'ABSENT'
            if live_status == 'away' and static_seconds >= static_absence_limit and not status_detail:
                status_detail = 'No face detected for 15 seconds — marked ABSENT.'
            elif live_status == 'spoof' and not status_detail:
                status_detail = 'No face/head movement detected for 15 seconds — marked ABSENT.'
        elif live_status == 'active' and face_present and static_seconds < static_absence_limit:
            attendance_status = 'PRESENT'

        values = (
            run['id'],
            classroom_id,
            g.web_user['id'],
            int(camera_on),
            live_status,
            attendance_status,
            int(face_present),
            absence_seconds,
            active_seconds,
            eyes_closed_seconds,
            blink_count,
            movement_score,
            status_detail,
            now.isoformat(),
            now.isoformat(),
        )
        connection.execute('''
            INSERT INTO web_classroom_attendance (
                run_id, classroom_id, user_id, camera_on, live_status, attendance_status,
                face_present, absence_seconds, active_seconds, eyes_closed_seconds,
                blink_count, movement_score, status_detail, last_update_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(run_id, user_id) DO UPDATE SET
                camera_on = excluded.camera_on,
                live_status = excluded.live_status,
                attendance_status = excluded.attendance_status,
                face_present = excluded.face_present,
                absence_seconds = excluded.absence_seconds,
                active_seconds = excluded.active_seconds,
                eyes_closed_seconds = excluded.eyes_closed_seconds,
                blink_count = excluded.blink_count,
                movement_score = excluded.movement_score,
                status_detail = excluded.status_detail,
                last_update_at = excluded.last_update_at,
                updated_at = excluded.updated_at
        ''', values)
        connection.execute('''
            INSERT INTO web_classroom_presence (classroom_id, user_id, last_seen_at)
            VALUES (?, ?, ?)
            ON CONFLICT(classroom_id, user_id)
            DO UPDATE SET last_seen_at = excluded.last_seen_at
        ''', (classroom_id, g.web_user['id'], now.isoformat()))
    return jsonify({
        'liveStatus': live_status,
        'attendanceStatus': attendance_status,
        'activeSeconds': active_seconds,
        'absenceSeconds': absence_seconds,
        'staticSeconds': round(static_seconds, 1),
        'thresholdSeconds': threshold_seconds,
        'reviewRequired': attendance_status == 'ABSENT',
    })


@app.route('/api/classrooms/<classroom_id>/sync-report', methods=['POST'])
@web_auth_required()
def sync_classroom_report(classroom_id):
    """Idempotently sync live class camera activity and attendance into Student Report."""
    data = request.get_json(silent=True) or {}
    try:
        face_in_frame_pct = max(0.0, min(100.0, float(data.get('face_in_frame_pct', 0) or 0)))
        head_movement_pct = max(0.0, min(100.0, float(data.get('head_movement_pct', 0) or 0)))
        eye_open_pct = max(0.0, min(100.0, float(data.get('eye_open_pct', 0) or 0)))
        active_seconds = max(0, int(float(data.get('active_seconds', 0) or 0)))
        absence_seconds = max(0, int(float(data.get('absence_seconds', 0) or 0)))
        static_seconds = max(0.0, float(data.get('static_seconds', 0) or 0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Camera activity metrics must be numeric.'}), 400

    attendance_status = str(data.get('attendance_status') or 'PRESENT').strip().upper()
    if attendance_status not in ('PRESENT', 'ABSENT'):
        attendance_status = 'ABSENT' if static_seconds >= 15 else 'PRESENT'
    live_status = str(data.get('live_status') or 'unverified').strip().lower()[:32]
    now_iso = datetime.now(timezone.utc).isoformat()

    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = (settings['current_run_id'] if settings and settings['current_run_id'] else None) or 'latest'
        session_id = f"live-class-{run_id}-{g.web_user['id']}"

        live_activity = {
            'classroomId': classroom_id,
            'classroomTitle': classroom['title'],
            'runId': run_id,
            'attendanceStatus': attendance_status,
            'liveStatus': live_status,
            'faceInFramePct': round(face_in_frame_pct, 1),
            'headMovementPct': round(head_movement_pct, 1),
            'eyeOpenPct': round(eye_open_pct, 1),
            'activeSeconds': active_seconds,
            'absenceSeconds': absence_seconds,
            'staticSeconds': round(static_seconds, 1),
            'updatedAt': now_iso,
        }

        existing = connection.execute(
            'SELECT id, engagement_summary_json FROM web_reports WHERE session_id = ? AND user_id = ?',
            (session_id, g.web_user['id'])
        ).fetchone()
        if existing:
            try:
                summary = json.loads(existing['engagement_summary_json'] or '{}')
                if not isinstance(summary, dict):
                    summary = {}
            except json.JSONDecodeError:
                summary = {}
            summary['liveClassActivity'] = live_activity
            connection.execute('''
                UPDATE web_reports
                SET focus_pct = ?,
                    notes = ?,
                    engagement_summary_json = ?
                WHERE id = ?
            ''', (
                round(face_in_frame_pct, 1),
                f"Live Class ({classroom['title']}) — Attendance: {attendance_status}, Face in frame: {round(face_in_frame_pct)}%, Head movement: {round(head_movement_pct)}%, Eye-open: {round(eye_open_pct)}%.",
                json.dumps(summary),
                existing['id'],
            ))
            report_id = existing['id']
        else:
            report_id = str(uuid.uuid4())
            summary = {'liveClassActivity': live_activity}
            connection.execute('''
                INSERT INTO web_reports (
                    id, session_id, user_id, focus_pct, confused_moments, quiz_score,
                    concentrated_pct, engaged_pct, confused_pct, bored_pct,
                    primary_state, dominant_emotion, engagement_summary_json,
                    weak_topics_json, flagged_timestamps_json, notes, transcript, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                report_id,
                session_id,
                g.web_user['id'],
                round(face_in_frame_pct, 1),
                0,
                0,
                0,
                0,
                0,
                0,
                'concentrated',
                'neutral',
                json.dumps(summary),
                json.dumps([]),
                json.dumps([]),
                f"Live Class ({classroom['title']}) — Attendance: {attendance_status}, Face in frame: {round(face_in_frame_pct)}%, Head movement: {round(head_movement_pct)}%, Eye-open: {round(eye_open_pct)}%.",
                '',
                now_iso,
            ))
    return jsonify({'success': True, 'reportId': report_id, 'liveClassActivity': live_activity})


@app.route('/api/classrooms/<classroom_id>/attendance', methods=['GET'])
@web_auth_required('teacher')
def get_classroom_attendance(classroom_id):
    now = datetime.now(timezone.utc)
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id, demo_mode FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = settings['current_run_id'] if settings else None
        run = connection.execute(
            'SELECT id FROM web_classroom_runs WHERE id = ?',
            (run_id,)
        ).fetchone() if run_id else None
        students = []
        live_video = connection.execute('''
            SELECT resource_id FROM web_classroom_live_video
            WHERE run_id = ?
        ''', (run['id'],)).fetchone() if run else None
        if run:
            rows = connection.execute('''
                SELECT u.id AS student_id, u.full_name, u.roll_number,
                       a.camera_on, a.live_status, a.attendance_status, a.face_present,
                       a.absence_seconds, a.active_seconds, a.eyes_closed_seconds,
                       a.blink_count, a.movement_score, a.status_detail, a.last_update_at,
                       (SELECT COUNT(*) FROM web_classroom_tasks t
                        WHERE t.run_id = ? AND t.task_type = 'pdf') AS pdf_task_count,
                       (SELECT COUNT(*) FROM web_classroom_tasks t
                        JOIN web_classroom_reading_progress rp ON rp.task_id = t.id
                        WHERE t.run_id = ? AND t.task_type = 'pdf'
                          AND rp.user_id = u.id AND rp.scrolled = 1
                          AND (rp.active_seconds >= 10 OR rp.progress_pct >= 80)) AS pdf_read_count,
                       COALESCE((SELECT SUM(rp.active_seconds)
                        FROM web_classroom_tasks t
                        JOIN web_classroom_reading_progress rp ON rp.task_id = t.id
                        WHERE t.run_id = ? AND t.task_type = 'pdf'
                          AND rp.user_id = u.id), 0) AS pdf_read_seconds,
                       (SELECT COUNT(*) FROM web_classroom_tasks t
                        WHERE t.run_id = ? AND t.task_type = 'question') AS question_count,
                       (SELECT COUNT(*) FROM web_classroom_tasks t
                        JOIN web_classroom_task_submissions s ON s.task_id = t.id
                        WHERE t.run_id = ? AND t.task_type = 'question'
                          AND s.user_id = u.id) AS submitted_count
                FROM web_classroom_members m
                JOIN web_users u ON u.id = m.user_id
                LEFT JOIN web_classroom_attendance a
                    ON a.run_id = ? AND a.user_id = u.id
                WHERE m.classroom_id = ?
                ORDER BY u.full_name
            ''', (
                run['id'], run['id'], run['id'], run['id'], run['id'], run['id'],
                classroom_id,
            )).fetchall()
            for row in rows:
                last_update = row['last_update_at']
                elapsed = 0
                live_status = row['live_status'] or 'unverified'
                attendance_status = row['attendance_status'] or 'PRESENT'
                active_seconds = row['active_seconds'] or 0
                absence_seconds = row['absence_seconds'] or 0
                if last_update and classroom['is_live']:
                    elapsed = max(0, int(
                        (now - datetime.fromisoformat(last_update)).total_seconds()
                    ))
                    if elapsed > 25 and live_status != 'unverified':
                        if live_status == 'active':
                            active_seconds += 25
                            absence_seconds += elapsed - 25
                            live_status = 'away'
                        else:
                            absence_seconds += elapsed
                        threshold = 30 if settings['demo_mode'] else 600
                        if live_status == 'spoof' or absence_seconds >= threshold:
                            attendance_status = 'ABSENT'
                        connection.execute('''
                            UPDATE web_classroom_attendance
                            SET camera_on = ?, live_status = ?, attendance_status = ?,
                                face_present = ?, active_seconds = ?, absence_seconds = ?,
                                last_update_at = ?, updated_at = ?
                            WHERE run_id = ? AND user_id = ?
                        ''', (
                            int(bool(row['camera_on']) and live_status != 'away'),
                            live_status,
                            attendance_status,
                            int(bool(row['face_present']) and live_status != 'away'),
                            active_seconds,
                            absence_seconds,
                            now.isoformat(),
                            now.isoformat(),
                            run['id'],
                            row['student_id'],
                        ))
                        elapsed = 0
                    else:
                        elapsed = min(30, elapsed)
                if elapsed:
                    active_seconds += elapsed if live_status == 'active' else 0
                    absence_seconds += elapsed if live_status not in ('active', 'unverified') else 0
                threshold = 30 if settings['demo_mode'] else 600
                if live_status == 'spoof' or absence_seconds >= threshold:
                    attendance_status = 'ABSENT'
                video_progress = connection.execute('''
                    SELECT active_seconds, max_position_seconds, duration_seconds
                    FROM web_classroom_video_progress
                    WHERE run_id = ? AND user_id = ? AND resource_id = ?
                ''', (run['id'], row['student_id'], live_video['resource_id'])).fetchone() if live_video else None
                latest_checkin = connection.execute('''
                    SELECT state, created_at FROM web_classroom_checkins
                    WHERE run_id = ? AND user_id = ?
                    ORDER BY created_at DESC LIMIT 1
                ''', (run['id'], row['student_id'])).fetchone()
                checkin_counts = connection.execute('''
                    SELECT state, COUNT(*) AS count
                    FROM web_classroom_checkins
                    WHERE run_id = ? AND user_id = ?
                    GROUP BY state
                ''', (run['id'], row['student_id'])).fetchall()
                checkin_total = sum(item['count'] for item in checkin_counts)
                checkin_scores = {
                    item['state']: round(item['count'] / checkin_total * 100, 1)
                    for item in checkin_counts
                } if checkin_total else {}
                video_seconds = video_progress['active_seconds'] if video_progress else 0
                video_position = video_progress['max_position_seconds'] if video_progress else 0
                video_duration = video_progress['duration_seconds'] if video_progress else 0
                video_watched = bool(
                    live_video
                    and video_seconds >= 10
                    and (video_seconds >= 30 or (
                        video_duration > 0 and video_position / video_duration >= 0.8
                    ))
                )
                pdf_count = row['pdf_task_count'] or 0
                read_count = row['pdf_read_count'] or 0
                task_count = row['question_count'] or 0
                submitted_count = row['submitted_count'] or 0
                possible = (
                    40 + (30 if pdf_count else 0) + (30 if task_count else 0)
                    + (20 if live_video else 0)
                )
                earned = (
                    (40 if live_status == 'active' else 0)
                    + (30 * read_count / pdf_count if pdf_count else 0)
                    + (30 * submitted_count / task_count if task_count else 0)
                    + (20 if video_watched else 0)
                )
                students.append({
                    'studentId': row['student_id'],
                    'studentName': row['full_name'],
                    'rollNumber': row['roll_number'],
                    'cameraOn': bool(row['camera_on']) if row['camera_on'] is not None else False,
                    'liveStatus': live_status,
                    'attendanceStatus': attendance_status,
                    'facePresent': bool(row['face_present']) if row['face_present'] is not None else False,
                    'absenceSeconds': absence_seconds,
                    'activeSeconds': active_seconds,
                    'eyesClosedSeconds': row['eyes_closed_seconds'] or 0,
                    'blinkCount': row['blink_count'] or 0,
                    'movementScore': row['movement_score'] or 0,
                    'statusDetail': row['status_detail'] or '',
                    'pdfTaskCount': pdf_count,
                    'pdfReadCount': read_count,
                    'pdfReadSeconds': row['pdf_read_seconds'] or 0,
                    'videoWatchSeconds': video_seconds,
                    'videoWatched': video_watched,
                    'reportedFeeling': latest_checkin['state'] if latest_checkin else None,
                    'reportedFeelingAt': latest_checkin['created_at'] if latest_checkin else None,
                    'checkinScores': checkin_scores,
                    'checkinCount': checkin_total,
                    'taskCount': task_count,
                    'taskSubmittedCount': submitted_count,
                    'participationScore': round(earned / possible * 100) if possible else 0,
                    'reviewRequired': attendance_status == 'ABSENT',
                    'updatedAt': last_update,
                })
        result = {
            'classroomId': classroom_id,
            'classTitle': classroom['title'],
            'isLive': bool(classroom['is_live']),
            'demoMode': bool(settings['demo_mode']) if settings else False,
            'thresholdSeconds': 30 if settings and settings['demo_mode'] else 600,
            'runId': run['id'] if run else None,
            'students': students,
        }
    return jsonify(result)


@app.route('/api/classrooms/<classroom_id>/live-video', methods=['GET', 'POST'])
@web_auth_required()
def classroom_live_video(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = settings['current_run_id'] if settings else None
        run = connection.execute(
            'SELECT id FROM web_classroom_runs WHERE id = ? AND ended_at IS NULL',
            (run_id,)
        ).fetchone() if run_id else None

        if request.method == 'POST':
            if g.web_user['role'] != 'teacher':
                return jsonify({'error': 'Only the teacher can push a live video.'}), 403
            if not classroom['is_live'] or not run:
                return jsonify({'error': 'Start the live class before pushing a video.'}), 409
            data = request.get_json(silent=True) or {}
            resource_id = str(data.get('resource_id') or '').strip()
            if not resource_id:
                connection.execute(
                    'DELETE FROM web_classroom_live_video WHERE run_id = ?',
                    (run['id'],)
                )
                return jsonify({'liveVideo': None})
            resource = connection.execute('''
                SELECT id, title FROM web_classroom_resources
                WHERE id = ? AND classroom_id = ? AND resource_type = 'video'
            ''', (resource_id, classroom_id)).fetchone()
            if not resource:
                return jsonify({'error': 'Choose a video uploaded to this class.'}), 400
            now = datetime.now(timezone.utc).isoformat()
            connection.execute('''
                INSERT INTO web_classroom_live_video (
                    run_id, classroom_id, resource_id, published_by, updated_at
                ) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(run_id) DO UPDATE SET
                    resource_id = excluded.resource_id,
                    published_by = excluded.published_by,
                    updated_at = excluded.updated_at
            ''', (run['id'], classroom_id, resource_id, g.web_user['id'], now))

        active_video = connection.execute('''
            SELECT r.id AS resource_id, r.title, lv.updated_at
            FROM web_classroom_live_video lv
            JOIN web_classroom_resources r ON r.id = lv.resource_id
            WHERE lv.run_id = ? AND lv.classroom_id = ?
        ''', (run['id'], classroom_id)).fetchone() if run else None
        return jsonify({
            'liveVideo': {
                'resourceId': active_video['resource_id'],
                'title': active_video['title'],
                'updatedAt': active_video['updated_at'],
            } if active_video else None,
            'runId': run['id'] if run else None,
        })


@app.route('/api/classrooms/<classroom_id>/video-progress', methods=['POST'])
@web_auth_required()
def update_classroom_video_progress(classroom_id):
    data = request.get_json(silent=True) or {}
    try:
        active_seconds = int(data.get('active_seconds', 0))
        position_seconds = float(data.get('position_seconds', 0))
        duration_seconds = float(data.get('duration_seconds', 0))
    except (TypeError, ValueError):
        return jsonify({'error': 'Video progress values must be numeric.'}), 400
    if (
        isinstance(data.get('active_seconds'), bool)
        or isinstance(data.get('position_seconds'), bool)
        or isinstance(data.get('duration_seconds'), bool)
        or not 1 <= active_seconds <= 15
        or not math.isfinite(position_seconds)
        or not math.isfinite(duration_seconds)
        or position_seconds < 0
        or duration_seconds < 0
        or (duration_seconds and position_seconds > duration_seconds + 1)
    ):
        return jsonify({'error': 'Video watch progress is outside the allowed range.'}), 400

    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or not classroom['is_live']:
            return jsonify({'error': 'Live class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = settings['current_run_id'] if settings else None
        live_video = connection.execute('''
            SELECT resource_id FROM web_classroom_live_video
            WHERE run_id = ? AND classroom_id = ?
        ''', (run_id, classroom_id)).fetchone() if run_id else None
        resource_id = str(data.get('resource_id', '')).strip()
        if not live_video or live_video['resource_id'] != resource_id:
            return jsonify({'error': 'This video is no longer shared in the live class.'}), 409
        now = datetime.now(timezone.utc).isoformat()
        connection.execute('''
            INSERT INTO web_classroom_video_progress (
                run_id, classroom_id, user_id, resource_id, active_seconds,
                max_position_seconds, duration_seconds, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(run_id, user_id, resource_id) DO UPDATE SET
                active_seconds = web_classroom_video_progress.active_seconds + excluded.active_seconds,
                max_position_seconds = MAX(
                    web_classroom_video_progress.max_position_seconds,
                    excluded.max_position_seconds
                ),
                duration_seconds = MAX(
                    web_classroom_video_progress.duration_seconds,
                    excluded.duration_seconds
                ),
                updated_at = excluded.updated_at
        ''', (
            run_id, classroom_id, g.web_user['id'], resource_id,
            active_seconds, position_seconds, duration_seconds, now,
        ))
        progress = connection.execute('''
            SELECT active_seconds, max_position_seconds, duration_seconds
            FROM web_classroom_video_progress
            WHERE run_id = ? AND user_id = ? AND resource_id = ?
        ''', (run_id, g.web_user['id'], resource_id)).fetchone()
    return jsonify({
        'activeSeconds': progress['active_seconds'],
        'positionSeconds': progress['max_position_seconds'],
        'durationSeconds': progress['duration_seconds'],
    })


@app.route('/api/classrooms/<classroom_id>/checkins', methods=['GET', 'POST'])
@web_auth_required()
def create_classroom_checkin(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or not classroom['is_live']:
            return jsonify({'error': 'Live class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = settings['current_run_id'] if settings else None
        run = connection.execute(
            'SELECT id FROM web_classroom_runs WHERE id = ? AND ended_at IS NULL',
            (run_id,)
        ).fetchone() if run_id else None
        if not run:
            return jsonify({'error': 'Live session is not ready.'}), 409
        if request.method == 'GET':
            rows = connection.execute('''
                SELECT state, COUNT(*) AS count
                FROM web_classroom_checkins
                WHERE run_id = ? AND user_id = ?
                GROUP BY state
            ''', (run['id'], g.web_user['id'])).fetchall()
            total = sum(row['count'] for row in rows)
            latest = connection.execute('''
                SELECT state, created_at FROM web_classroom_checkins
                WHERE run_id = ? AND user_id = ?
                ORDER BY created_at DESC LIMIT 1
            ''', (run['id'], g.web_user['id'])).fetchone()
            return jsonify({
                'scores': {
                    row['state']: round(row['count'] / total * 100, 1)
                    for row in rows
                } if total else {},
                'count': total,
                'latestState': latest['state'] if latest else None,
                'latestAt': latest['created_at'] if latest else None,
            })

        data = request.get_json(silent=True) or {}
        state = str(data.get('state', '')).strip().lower()
        allowed_states = {
            'focused', 'engaged', 'confused', 'bored', 'happy', 'worried', 'angry',
        }
        if state not in allowed_states:
            return jsonify({'error': 'Choose one of the available self-reported check-ins.'}), 400
        created_at = datetime.now(timezone.utc).isoformat()
        connection.execute('''
            INSERT INTO web_classroom_checkins (
                id, run_id, classroom_id, user_id, state, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
        ''', (
            str(uuid.uuid4()), run['id'], classroom_id,
            g.web_user['id'], state, created_at,
        ))
    return jsonify({'state': state, 'createdAt': created_at}), 201


@app.route('/api/classrooms/<classroom_id>/tasks', methods=['GET', 'POST'])
@web_auth_required()
def classroom_tasks(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        run_id = settings['current_run_id'] if settings else None
        run = connection.execute(
            'SELECT id FROM web_classroom_runs WHERE id = ?',
            (run_id,)
        ).fetchone() if run_id else None

        if request.method == 'POST':
            if g.web_user['role'] != 'teacher':
                return jsonify({'error': 'You do not have permission to publish a class task.'}), 403
            data = request.get_json(silent=True) or {}
            task_type = str(data.get('type', '')).strip().lower()
            prompt = str(data.get('prompt', '')).strip()
            if task_type not in ('pdf', 'question'):
                return jsonify({'error': 'Task type must be pdf or question.'}), 400
            if task_type == 'question' and (not prompt or len(prompt) > 2000):
                return jsonify({'error': 'Enter a class question (up to 2000 characters).'}), 400
            if task_type == 'pdf':
                resource_id = str(data.get('resource_id', '')).strip()
                resource = connection.execute('''
                    SELECT id FROM web_classroom_resources
                    WHERE id = ? AND classroom_id = ? AND resource_type = 'pdf'
                ''', (resource_id, classroom_id)).fetchone()
                if not resource:
                    return jsonify({'error': 'Choose a PDF uploaded to this class.'}), 400
                prompt = prompt[:2000]
            else:
                resource_id = None
            if not classroom['is_live'] or not run:
                return jsonify({'error': 'Start the live class before publishing tasks.'}), 409

            task_id = str(uuid.uuid4())
            created_at = datetime.now(timezone.utc).isoformat()
            connection.execute('''
                INSERT INTO web_classroom_tasks (
                    id, run_id, classroom_id, created_by, task_type, resource_id, prompt, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                task_id, run['id'], classroom_id, g.web_user['id'],
                task_type, resource_id, prompt, created_at,
            ))
            return jsonify({
                'task': {
                    'id': task_id,
                    'type': task_type,
                    'resourceId': resource_id,
                    'prompt': prompt,
                    'createdAt': created_at,
                }
            }), 201

        tasks = []
        if run:
            rows = connection.execute('''
                SELECT t.id, t.task_type, t.resource_id, t.prompt, t.created_at,
                       r.title AS resource_title, r.original_name,
                       s.answer, s.submitted_at,
                       rp.active_seconds AS reading_seconds, rp.scrolled,
                       rp.progress_pct, rp.opened_at
                FROM web_classroom_tasks t
                LEFT JOIN web_classroom_resources r ON r.id = t.resource_id
                LEFT JOIN web_classroom_task_submissions s
                    ON s.task_id = t.id AND s.user_id = ?
                LEFT JOIN web_classroom_reading_progress rp
                    ON rp.task_id = t.id AND rp.user_id = ?
                WHERE t.run_id = ?
                ORDER BY t.created_at DESC
            ''', (g.web_user['id'], g.web_user['id'], run['id'])).fetchall()
            for row in rows:
                task = {
                    'id': row['id'],
                    'type': row['task_type'],
                    'resourceId': row['resource_id'],
                    'resourceTitle': row['resource_title'],
                    'originalName': row['original_name'],
                    'prompt': row['prompt'],
                    'createdAt': row['created_at'],
                }
                if g.web_user['role'] == 'student':
                    task['submission'] = {
                        'answer': row['answer'],
                        'submittedAt': row['submitted_at'],
                    } if row['submitted_at'] else None
                    task['reading'] = {
                        'activeSeconds': row['reading_seconds'] or 0,
                        'scrolled': bool(row['scrolled']),
                        'progressPct': row['progress_pct'] or 0,
                        'openedAt': row['opened_at'],
                        'isRead': bool(
                            row['scrolled']
                            and ((row['reading_seconds'] or 0) >= 10 or (row['progress_pct'] or 0) >= 80)
                        ),
                    } if row['resource_id'] else None
                else:
                    task['submittedCount'] = connection.execute(
                        'SELECT COUNT(*) AS count FROM web_classroom_task_submissions WHERE task_id = ?',
                        (row['id'],)
                    ).fetchone()['count']
                    task['studentCount'] = connection.execute(
                        'SELECT COUNT(*) AS count FROM web_classroom_members WHERE classroom_id = ?',
                        (classroom_id,)
                    ).fetchone()['count']
                    if row['task_type'] == 'pdf':
                        task['readCount'] = connection.execute('''
                            SELECT COUNT(*) AS count
                            FROM web_classroom_reading_progress
                            WHERE task_id = ? AND scrolled = 1
                              AND (active_seconds >= 10 OR progress_pct >= 80)
                        ''', (row['id'],)).fetchone()['count']
                tasks.append(task)
    return jsonify({'tasks': tasks, 'runId': run['id'] if run else None})


@app.route('/api/classrooms/<classroom_id>/tasks/<task_id>/submit', methods=['POST'])
@web_auth_required()
def submit_classroom_task(classroom_id, task_id):
    data = request.get_json(silent=True) or {}
    answer = str(data.get('answer', '')).strip()
    if not answer or len(answer) > 5000:
        return jsonify({'error': 'Enter an answer (up to 5000 characters).'}), 400
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or not classroom['is_live']:
            return jsonify({'error': 'Live class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if not settings or not settings['current_run_id']:
            return jsonify({'error': 'Live session is not ready.'}), 409
        task = connection.execute('''
            SELECT id FROM web_classroom_tasks
            WHERE id = ? AND classroom_id = ? AND run_id = ? AND task_type = 'question'
        ''', (task_id, classroom_id, settings['current_run_id'])).fetchone()
        if not task:
            return jsonify({'error': 'Live question not found.'}), 404
        now = datetime.now(timezone.utc).isoformat()
        connection.execute('''
            INSERT INTO web_classroom_task_submissions (task_id, user_id, answer, submitted_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(task_id, user_id)
            DO UPDATE SET answer = excluded.answer, submitted_at = excluded.submitted_at
        ''', (task_id, g.web_user['id'], answer, now))
    return jsonify({'success': True, 'submittedAt': now})


@app.route('/api/classrooms/<classroom_id>/tasks/<task_id>/reading', methods=['POST'])
@web_auth_required()
def update_classroom_reading(classroom_id, task_id):
    data = request.get_json(silent=True) or {}
    scrolled = data.get('scrolled', False)
    if not isinstance(scrolled, bool):
        return jsonify({'error': 'scrolled must be true or false.'}), 400
    try:
        added_seconds = max(0, min(30, int(data.get('active_seconds', 0))))
        progress_pct = max(0.0, min(100.0, float(data.get('progress_pct', 0))))
    except (TypeError, ValueError):
        return jsonify({'error': 'Reading duration and progress must be numeric.'}), 400
    now = datetime.now(timezone.utc).isoformat()
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or not classroom['is_live']:
            return jsonify({'error': 'Live class not found.'}), 404
        settings = connection.execute(
            'SELECT current_run_id FROM web_classroom_settings WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if not settings or not settings['current_run_id']:
            return jsonify({'error': 'Live session is not ready.'}), 409
        task = connection.execute('''
            SELECT id FROM web_classroom_tasks
            WHERE id = ? AND classroom_id = ? AND run_id = ? AND task_type = 'pdf'
        ''', (task_id, classroom_id, settings['current_run_id'])).fetchone()
        if not task:
            return jsonify({'error': 'PDF reading task not found.'}), 404
        connection.execute('''
            INSERT INTO web_classroom_reading_progress (
                task_id, user_id, active_seconds, scrolled, progress_pct, opened_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(task_id, user_id) DO UPDATE SET
                active_seconds = web_classroom_reading_progress.active_seconds + excluded.active_seconds,
                scrolled = MAX(web_classroom_reading_progress.scrolled, excluded.scrolled),
                progress_pct = MAX(web_classroom_reading_progress.progress_pct, excluded.progress_pct),
                updated_at = excluded.updated_at
        ''', (
            task_id, g.web_user['id'], added_seconds, int(scrolled),
            progress_pct, now, now,
        ))
        progress = connection.execute('''
            SELECT active_seconds, scrolled, progress_pct
            FROM web_classroom_reading_progress
            WHERE task_id = ? AND user_id = ?
        ''', (task_id, g.web_user['id'])).fetchone()
    is_read = bool(
        progress['scrolled']
        and (progress['active_seconds'] >= 10 or progress['progress_pct'] >= 80)
    )
    return jsonify({
        'activeSeconds': progress['active_seconds'],
        'scrolled': bool(progress['scrolled']),
        'progressPct': progress['progress_pct'],
        'isRead': is_read,
    })


@app.route('/api/classrooms/<classroom_id>/presence', methods=['POST', 'DELETE'])
@web_auth_required()
def classroom_presence(classroom_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        if request.method == 'DELETE':
            connection.execute(
                'DELETE FROM web_classroom_presence WHERE classroom_id = ? AND user_id = ?',
                (classroom_id, g.web_user['id'])
            )
            return jsonify({'success': True})
        if not classroom['is_live']:
            return jsonify({'error': 'This class is not live.'}), 409

        now = datetime.now(timezone.utc)
        active_since = (now - timedelta(seconds=60)).isoformat()
        already_present = connection.execute('''
            SELECT 1 FROM web_classroom_presence
            WHERE classroom_id = ? AND user_id = ? AND last_seen_at >= ?
        ''', (classroom_id, g.web_user['id'], active_since)).fetchone()
        active_count = connection.execute('''
            SELECT COUNT(*) AS count FROM web_classroom_presence
            WHERE classroom_id = ? AND last_seen_at >= ?
        ''', (classroom_id, active_since)).fetchone()['count']
        if not already_present and active_count >= 6:
            return jsonify({'error': 'This live class is full (maximum 6 participants).'}), 409

        connection.execute('''
            INSERT INTO web_classroom_presence (classroom_id, user_id, last_seen_at)
            VALUES (?, ?, ?)
            ON CONFLICT(classroom_id, user_id)
            DO UPDATE SET last_seen_at = excluded.last_seen_at
        ''', (classroom_id, g.web_user['id'], now.isoformat()))
    return jsonify({'success': True})


@app.route('/api/classrooms/<classroom_id>/participants', methods=['GET'])
@web_auth_required()
def get_classroom_participants(classroom_id):
    active_since = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        participants = connection.execute('''
            SELECT u.id, u.full_name, u.role
            FROM web_classroom_presence p
            JOIN web_users u ON u.id = p.user_id
            WHERE p.classroom_id = ? AND p.last_seen_at >= ?
            ORDER BY CASE u.role WHEN 'teacher' THEN 0 ELSE 1 END, u.full_name
        ''', (classroom_id, active_since)).fetchall()
    return jsonify({'participants': [{
        'id': row['id'],
        'fullName': row['full_name'],
        'role': row['role'],
    } for row in participants]})


@app.route('/api/classrooms/<classroom_id>/signals', methods=['GET'])
@web_auth_required()
def get_classroom_signals(classroom_id):
    try:
        after_id = max(0, int(request.args.get('after', '0')))
    except ValueError:
        return jsonify({'error': 'Signal cursor must be an integer.'}), 400
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        signals = connection.execute('''
            SELECT id, sender_id, signal_type, payload_json
            FROM web_classroom_signals
            WHERE classroom_id = ? AND recipient_id = ? AND id > ?
            ORDER BY id LIMIT 100
        ''', (classroom_id, g.web_user['id'], after_id)).fetchall()
    return jsonify({'signals': [{
        'id': row['id'],
        'senderId': row['sender_id'],
        'type': row['signal_type'],
        'payload': json.loads(row['payload_json']),
    } for row in signals]})


@app.route('/api/classrooms/<classroom_id>/signals', methods=['POST'])
@web_auth_required()
def send_classroom_signal(classroom_id):
    data = request.get_json(silent=True) or {}
    recipient_id = str(data.get('recipient_id', '')).strip()
    signal_type = str(data.get('type', '')).strip().lower()
    payload = data.get('payload')
    if not recipient_id or signal_type not in ('offer', 'answer', 'ice') or not isinstance(payload, dict):
        return jsonify({'error': 'A recipient, supported signal type, and object payload are required.'}), 400

    payload_json = json.dumps(payload, separators=(',', ':'))
    if len(payload_json) > 262144:
        return jsonify({'error': 'Signaling payload is too large.'}), 413

    active_since = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        if not classroom['is_live']:
            return jsonify({'error': 'This class is not live.'}), 409
        sender_present = connection.execute('''
            SELECT 1 FROM web_classroom_presence
            WHERE classroom_id = ? AND user_id = ? AND last_seen_at >= ?
        ''', (classroom_id, g.web_user['id'], active_since)).fetchone()
        recipient_present = connection.execute('''
            SELECT 1 FROM web_classroom_presence
            WHERE classroom_id = ? AND user_id = ? AND last_seen_at >= ?
        ''', (classroom_id, recipient_id, active_since)).fetchone()
        if not sender_present or not recipient_present or recipient_id == g.web_user['id']:
            return jsonify({'error': 'Both participants must be present in this live class.'}), 409
        connection.execute('''
            INSERT INTO web_classroom_signals (
                classroom_id, sender_id, recipient_id, signal_type, payload_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
        ''', (
            classroom_id, g.web_user['id'], recipient_id, signal_type, payload_json,
            datetime.now(timezone.utc).isoformat(),
        ))
        expiry = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        connection.execute(
            'DELETE FROM web_classroom_signals WHERE created_at < ?', (expiry,)
        )
    return jsonify({'success': True}), 201


@app.route('/api/classrooms/<classroom_id>/resources', methods=['POST'])
@web_auth_required('teacher')
def upload_classroom_resource(classroom_id):
    uploaded_file = request.files.get('file')
    resource_type = str(request.form.get('type', '')).strip().lower()
    if not uploaded_file or not uploaded_file.filename:
        return jsonify({'error': 'Choose an MP4/WebM video or PDF file to upload.'}), 400

    original_name = secure_filename(uploaded_file.filename)
    extension = Path(original_name).suffix.lower()
    allowed_files = {
        '.mp4': ('video', 'video/mp4'),
        '.webm': ('video', 'video/webm'),
        '.pdf': ('pdf', 'application/pdf'),
    }
    if extension not in allowed_files or allowed_files[extension][0] != resource_type:
        return jsonify({'error': 'Only MP4/WebM videos and PDF notes are supported.'}), 400

    uploaded_file.stream.seek(0, os.SEEK_END)
    size_bytes = uploaded_file.stream.tell()
    uploaded_file.stream.seek(0)
    size_limit = 25 * 1024 * 1024 if resource_type == 'pdf' else 250 * 1024 * 1024
    if size_bytes == 0:
        return jsonify({'error': 'The selected file is empty.'}), 400
    if size_bytes > size_limit:
        return jsonify({'error': 'PDF notes are limited to 25 MB; videos are limited to 250 MB.'}), 413
    if resource_type == 'pdf' and uploaded_file.stream.read(5) != b'%PDF-':
        return jsonify({'error': 'The selected file is not a valid PDF.'}), 400
    uploaded_file.stream.seek(0)

    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None or g.web_user['role'] != 'teacher':
            return jsonify({'error': 'Class not found.'}), 404
        archived = connection.execute(
            'SELECT 1 FROM web_classroom_archives WHERE classroom_id = ?',
            (classroom_id,)
        ).fetchone()
        if archived:
            return jsonify({'error': 'Restore this class before uploading resources.'}), 409

    resource_id = str(uuid.uuid4())
    stored_name = f'{uuid.uuid4().hex}{extension}'
    resource_path = CLASSROOM_UPLOAD_DIR / stored_name
    title = str(request.form.get('title', '')).strip()[:160] or Path(original_name).stem[:160]
    created_at = datetime.now(timezone.utc).isoformat()
    uploaded_file.save(resource_path)
    persisted = False
    try:
        with get_web_database() as connection:
            connection.execute('''
                INSERT INTO web_classroom_resources (
                    id, classroom_id, uploaded_by, title, original_name, stored_name,
                    resource_type, mime_type, size_bytes, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                resource_id, classroom_id, g.web_user['id'], title, original_name,
                stored_name, resource_type, allowed_files[extension][1], size_bytes, created_at,
            ))
        persisted = True
    finally:
        if not persisted and resource_path.exists():
            resource_path.unlink()
    return jsonify({
        'resource': {
            'id': resource_id,
            'title': title,
            'originalName': original_name,
            'type': resource_type,
            'mimeType': allowed_files[extension][1],
            'sizeBytes': size_bytes,
            'createdAt': created_at,
        }
    }), 201


@app.route('/api/classrooms/<classroom_id>/resources/<resource_id>/link', methods=['POST'])
@web_auth_required()
def get_classroom_resource_link(classroom_id, resource_id):
    with get_web_database() as connection:
        classroom = classroom_is_accessible(connection, classroom_id)
        if classroom is None:
            return jsonify({'error': 'Class not found.'}), 404
        resource = connection.execute('''
            SELECT id FROM web_classroom_resources
            WHERE id = ? AND classroom_id = ?
        ''', (resource_id, classroom_id)).fetchone()
        if resource is None:
            return jsonify({'error': 'Class resource not found.'}), 404
    token = resource_link_signer.dumps({
        'classroom_id': classroom_id,
        'resource_id': resource_id,
        'user_id': g.web_user['id'],
    }, salt='focuslearn-classroom-resource')
    path = f'/api/classrooms/resources/{resource_id}/file?token={token}'
    return jsonify({'path': path})


@app.route('/api/classrooms/<classroom_id>/resources/<resource_id>', methods=['DELETE'])
@web_auth_required('teacher')
def delete_classroom_video(classroom_id, resource_id):
    resource_path = None
    staged_path = None
    try:
        with get_web_database() as connection:
            classroom = classroom_is_accessible(connection, classroom_id)
            if classroom is None:
                return jsonify({'error': 'Class not found.'}), 404
            resource = connection.execute('''
                SELECT stored_name, resource_type FROM web_classroom_resources
                WHERE id = ? AND classroom_id = ?
            ''', (resource_id, classroom_id)).fetchone()
            if resource is None:
                return jsonify({'error': 'Class resource not found.'}), 404
            if resource['resource_type'] != 'video':
                return jsonify({'error': 'Only recorded videos can be deleted here.'}), 400

            upload_root = CLASSROOM_UPLOAD_DIR.resolve()
            resource_path = (CLASSROOM_UPLOAD_DIR / resource['stored_name']).resolve()
            if resource_path.parent != upload_root:
                app.logger.error('Refusing to delete classroom video outside the upload directory.')
                return jsonify({'error': 'The video path is invalid; no data was deleted.'}), 500
            if not resource_path.is_file():
                return jsonify({'error': 'The video file is missing; no data was deleted.'}), 404

            staged_path = upload_root / f'.{uuid.uuid4().hex}.pending-delete'
            resource_path.replace(staged_path)
            connection.execute(
                'DELETE FROM web_classroom_live_video WHERE resource_id = ?',
                (resource_id,)
            )
            connection.execute(
                'DELETE FROM web_classroom_video_progress WHERE resource_id = ?',
                (resource_id,)
            )
            connection.execute(
                'DELETE FROM web_classroom_resources WHERE id = ? AND classroom_id = ?',
                (resource_id, classroom_id)
            )
    except (OSError, sqlite3.Error) as error:
        if staged_path and staged_path.exists() and resource_path and not resource_path.exists():
            try:
                staged_path.replace(resource_path)
            except OSError:
                app.logger.exception('Could not restore a video after a failed database delete.')
        app.logger.exception('Could not delete classroom video: %s', error)
        return jsonify({'error': 'The video could not be deleted. Please retry or contact support.'}), 500

    try:
        staged_path.unlink()
    except OSError:
        app.logger.exception('A deleted classroom video remains in pending-delete storage.')
        return jsonify({
            'error': 'The video was removed from the class, but storage cleanup failed. Contact support.'
        }), 500
    return jsonify({'success': True})


@app.route('/api/classrooms/resources/<resource_id>/file', methods=['GET'])
def serve_classroom_resource(resource_id):
    token = request.args.get('token', '')
    try:
        token_data = resource_link_signer.loads(
            token, salt='focuslearn-classroom-resource', max_age=3600
        )
    except (BadSignature, SignatureExpired):
        return jsonify({'error': 'This resource link is invalid or expired.'}), 403
    if token_data.get('resource_id') != resource_id:
        return jsonify({'error': 'This resource link is invalid.'}), 403

    with get_web_database() as connection:
        resource = connection.execute(
            'SELECT * FROM web_classroom_resources WHERE id = ?', (resource_id,)
        ).fetchone()
        member = connection.execute(
            'SELECT 1 FROM web_classroom_members WHERE classroom_id = ? AND user_id = ?',
            (token_data.get('classroom_id'), token_data.get('user_id'))
        ).fetchone()
        classroom = connection.execute(
            '''SELECT teacher_id,
                      EXISTS(
                          SELECT 1 FROM web_classroom_archives
                          WHERE classroom_id = web_classrooms.id
                      ) AS is_archived
               FROM web_classrooms WHERE id = ?''',
            (token_data.get('classroom_id'),)
        ).fetchone()
    if (
        resource is None
        or resource['classroom_id'] != token_data.get('classroom_id')
        or classroom is None
        or not (member or classroom['teacher_id'] == token_data.get('user_id'))
        or (classroom['is_archived'] and classroom['teacher_id'] != token_data.get('user_id'))
    ):
        return jsonify({'error': 'Class resource not found.'}), 404

    resource_path = CLASSROOM_UPLOAD_DIR / resource['stored_name']
    if not resource_path.is_file():
        return jsonify({'error': 'The uploaded file is no longer available.'}), 404
    return send_file(
        resource_path,
        mimetype=resource['mime_type'],
        as_attachment=False,
        download_name=resource['original_name'],
        conditional=True,
        max_age=6 * 60 * 60,
    )














import gradio as gr
from a2wsgi import WSGIMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

try:
    import spaces
    gpu_decorator = spaces.GPU
except Exception:
    gpu_decorator = lambda fn: fn

@gpu_decorator
def keep_alive(x):
    return 'FocusLearn API Running'

with gr.Blocks(title='FocusLearn API') as demo:
    gr.Markdown('# FocusLearn Backend API is Running')
    btn = gr.Button('Status')
    out = gr.Textbox()
    btn.click(keep_alive, inputs=btn, outputs=out)

flask_asgi = WSGIMiddleware(app)

class FlaskApiMiddleware:
    def __init__(self, asgi_app):
        self.asgi_app = asgi_app
    async def __call__(self, scope, receive, send):
        if scope.get('type') == 'http' and scope.get('path', '').startswith('/api'):
            await flask_asgi(scope, receive, send)
            return
        await self.asgi_app(scope, receive, send)

if __name__ == '__main__':
    from starlette.middleware import Middleware
    demo.launch(
        server_name='0.0.0.0',
        server_port=7860,
        ssr_mode=False,
        app_kwargs={'middleware': [Middleware(FlaskApiMiddleware)]}
    )





