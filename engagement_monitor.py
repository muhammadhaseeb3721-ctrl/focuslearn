import cv2
from deepface import DeepFace
import time
from collections import deque
import numpy as np
from datetime import datetime
import json
import argparse
from pathlib import Path
try:
    import pyaudio
except ImportError:
    class _DummyPyAudio:
        paInt16 = 8
        def PyAudio(self):
            return self
        def get_sample_size(self, fmt):
            return 2
        def open(self, *args, **kwargs):
            raise RuntimeError('No hardware mic on cloud')
        def terminate(self):
            pass
    pyaudio = _DummyPyAudio()
import wave
import threading

class AudioRecorder:
    """Handles audio recording in a separate thread."""
    
    def __init__(self, output_path, sample_rate=44100, channels=1):
        """
        Initialize audio recorder.
        
        Args:
            output_path: Path to save the WAV file
            sample_rate: Audio sample rate (44100 Hz is CD quality)
            channels: Number of audio channels (1=mono, 2=stereo)
        """
        self.output_path = output_path
        self.sample_rate = sample_rate
        self.channels = channels
        self.chunk_size = 1024
        self.format = pyaudio.paInt16
        
        self.audio = pyaudio.PyAudio()
        self.stream = None
        self.frames = []
        self.is_recording = False
        self.recording_thread = None
        
    def start_recording(self):
        """Start recording audio in a separate thread."""
        self.is_recording = True
        self.frames = []
        
        try:
            self.stream = self.audio.open(
                format=self.format,
                channels=self.channels,
                rate=self.sample_rate,
                input=True,
                frames_per_buffer=self.chunk_size
            )
            
            self.recording_thread = threading.Thread(target=self._record_audio, daemon=True)
            self.recording_thread.start()
            return True
            
        except Exception as e:
            print(f"⚠️  Warning: Could not start audio recording: {e}")
            return False
    
    def _record_audio(self):
        """Internal method to record audio frames."""
        while self.is_recording:
            try:
                data = self.stream.read(self.chunk_size, exception_on_overflow=False)
                self.frames.append(data)
            except Exception as e:
                print(f"⚠️  Audio recording error: {e}")
                break
    
    def stop_recording(self):
        """Stop recording and save to WAV file."""
        self.is_recording = False
        
        # Wait for recording thread to finish
        if self.recording_thread:
            self.recording_thread.join(timeout=2.0)
        
        # Close stream
        if self.stream:
            self.stream.stop_stream()
            self.stream.close()
        
        # Save to WAV file
        if self.frames:
            try:
                wf = wave.open(str(self.output_path), 'wb')
                wf.setnchannels(self.channels)
                wf.setsampwidth(self.audio.get_sample_size(self.format))
                wf.setframerate(self.sample_rate)
                wf.writeframes(b''.join(self.frames))
                wf.close()
                return True
            except Exception as e:
                print(f"⚠️  Error saving audio file: {e}")
                return False
        
        return False
    
    def cleanup(self):
        """Cleanup audio resources."""
        if self.stream:
            self.stream.close()
        self.audio.terminate()


class EngagementMonitor:
    def __init__(self, analysis_interval=30, history_length=100, lecture_name=None):
        """
        Initialize the engagement monitor.
        
        Args:
            analysis_interval: Number of frames between analyses (lower = more frequent but slower)
            history_length: Number of data points to keep in time-series history
            lecture_name: Name of the lecture for file naming
        """
        self.analysis_interval = analysis_interval
        self.frame_count = 0
        self.lecture_name = lecture_name
        
        # Recording metadata
        self.recording_start_time = None
        self.recording_end_time = None
        self.is_recording = False
        
        # Store recent emotions for smoothing
        self.emotion_history = deque(maxlen=10)
        
        # Time-series data for all 4 engagement states
        self.engagement_scores_history = {
            'concentrated': deque(maxlen=history_length),
            'confused': deque(maxlen=history_length),
            'bored': deque(maxlen=history_length),
            'engaged': deque(maxlen=history_length)
        }
        self.timestamps = deque(maxlen=history_length)
        
        # Current metrics
        self.engagement_state = "Starting..."
        self.dominant_emotion = "neutral"
        self.confidence = 0.0
        self.current_scores = {
            'concentrated': 0.0,
            'confused': 0.0,
            'bored': 0.0,
            'engaged': 0.0
        }
        
        # Color schemes
        self.colors = {
            'concentrated': (0, 255, 0),      # Green
            'confused': (0, 165, 255),        # Orange
            'bored': (0, 0, 255),             # Red
            'engaged': (0, 255, 255),         # Yellow
            'neutral': (255, 255, 255)        # White
        }
        
        # Plot colors (for potential future use)
        self.plot_colors = {
            'concentrated': '#00FF00',  # Green
            'confused': '#FFA500',      # Orange
            'bored': '#FF0000',         # Red
            'engaged': '#FFFF00'        # Yellow
        }
        
    def start_recording(self):
        """Start recording engagement data."""
        self.recording_start_time = datetime.now()
        self.is_recording = True
        print(f"\n🔴 Recording started at {self.recording_start_time.strftime('%H:%M:%S')}")
        if self.lecture_name:
            print(f"   Lecture: {self.lecture_name}")
        print(f"   Audio: Recording from default microphone")
        
    def analyze_frame(self, frame):
        """Analyze a single frame for emotions and engagement."""
        try:
            # Analyze face with DeepFace
            result = DeepFace.analyze(
                frame, 
                actions=['emotion'],
                enforce_detection=False,
                detector_backend='opencv',
                silent=True
            )
            
            # Handle both single face and multiple faces
            if isinstance(result, list):
                result = result[0]
            
            # Get emotion data (cast numpy scalars to plain Python floats for JSON safety)
            emotions = {k: float(v) for k, v in (result.get('emotion') or {}).items()}
            self.dominant_emotion = str(result.get('dominant_emotion') or 'neutral')
            
            # Store in history
            self.emotion_history.append(emotions)
            
            # Calculate engagement scores for all states
            scores = self._calculate_all_engagement_scores(emotions)
            self.current_scores = scores
            
            # Store time-series data
            current_time = float(time.time())
            self.timestamps.append(current_time)
            for state, score in scores.items():
                self.engagement_scores_history[state].append(float(score))
            
            # Determine winner-takes-all state
            self.engagement_state = max(scores, key=scores.get)
            self.confidence = float(scores[self.engagement_state])
            
            return True
            
        except Exception as e:
            # No face detected or other error
            print(f"Warning: EngagementMonitor.analyze_frame failed: {e}")
            return False
    
    def _calculate_all_engagement_scores(self, emotions):
        """
        Calculate scores for all 4 engagement states.
        Returns a dict with plain Python float scores clamped to 0..100.
        """
        def val(key):
            return float(emotions.get(key, 0.0) or 0.0)
        raw_scores = {
            'concentrated': val('neutral') + val('happy') * 0.5,
            'confused': val('fear') + val('surprise') * 0.7 + val('sad') * 0.5,
            'bored': val('sad') * 0.8 + val('angry') * 0.3,
            'engaged': val('happy') + val('surprise') * 0.6
        }
        return {
            key: round(max(0.0, min(100.0, float(score))), 2)
            for key, score in raw_scores.items()
        }
    
    def get_smoothed_state(self):
        """Get smoothed engagement state based on recent history."""
        if len(self.emotion_history) < 3:
            return self.engagement_state
        
        # Average recent emotions
        avg_emotions = {}
        for emotion in self.emotion_history[0].keys():
            avg_emotions[emotion] = np.mean([e[emotion] for e in self.emotion_history])
        
        scores = self._calculate_all_engagement_scores(avg_emotions)
        return max(scores, key=scores.get)
    
    def _find_key_moments(self):
        """Identify key moments: confusion peaks, boredom periods, engagement drops."""
        if len(self.timestamps) < 10:
            return {}
        
        timestamps_list = list(self.timestamps)
        start_time = timestamps_list[0]
        
        # Find confusion peaks (confusion > 70 for at least 3 consecutive readings)
        confusion_scores = list(self.engagement_scores_history['confused'])
        confusion_peaks = []
        i = 0
        while i < len(confusion_scores) - 2:
            if confusion_scores[i] > 70 and confusion_scores[i+1] > 70 and confusion_scores[i+2] > 70:
                peak_start = i
                while i < len(confusion_scores) and confusion_scores[i] > 70:
                    i += 1
                peak_end = i - 1
                
                confusion_peaks.append({
                    'timestamp': datetime.fromtimestamp(timestamps_list[peak_start]).strftime('%H:%M:%S'),
                    'elapsed_seconds': round(float(timestamps_list[peak_start] - start_time), 1),
                    'duration_seconds': round(float(timestamps_list[peak_end] - timestamps_list[peak_start]), 1),
                    'avg_score': round(float(np.mean(confusion_scores[peak_start:peak_end+1])), 2),
                    'peak_score': round(float(max(confusion_scores[peak_start:peak_end+1])), 2)
                })
            i += 1
        
        # Find boredom periods (boredom > 60 for at least 5 consecutive readings)
        boredom_scores = list(self.engagement_scores_history['bored'])
        boredom_periods = []
        i = 0
        while i < len(boredom_scores) - 4:
            if all(score > 60 for score in boredom_scores[i:i+5]):
                period_start = i
                while i < len(boredom_scores) and boredom_scores[i] > 60:
                    i += 1
                period_end = i - 1
                
                boredom_periods.append({
                    'start_timestamp': datetime.fromtimestamp(timestamps_list[period_start]).strftime('%H:%M:%S'),
                    'end_timestamp': datetime.fromtimestamp(timestamps_list[period_end]).strftime('%H:%M:%S'),
                    'start_elapsed': round(float(timestamps_list[period_start] - start_time), 1),
                    'end_elapsed': round(float(timestamps_list[period_end] - start_time), 1),
                    'duration_seconds': round(float(timestamps_list[period_end] - timestamps_list[period_start]), 1),
                    'avg_score': round(float(np.mean(boredom_scores[period_start:period_end+1])), 2)
                })
            i += 1
        
        return {
            'confusion_peaks': confusion_peaks[:10],  # Top 10
            'boredom_periods': boredom_periods[:5]     # Top 5
        }
    
    def export_data(self, output_dir='./data/engagement', audio_path=None):
        """
        Export engagement data to JSON file.
        
        Args:
            output_dir: Directory to save engagement data
            audio_path: Path to the audio file (if recorded)
        """
        # Create output directory if it doesn't exist
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)
        
        # Generate filename
        self.recording_end_time = datetime.now()
        timestamp_str = self.recording_start_time.strftime('%Y-%m-%d_%H-%M-%S')
        
        if self.lecture_name:
            filename = f"engagement_{self.lecture_name}_{timestamp_str}.json"
        else:
            filename = f"engagement_{timestamp_str}.json"
        
        filepath = output_path / filename
        
        # Build timeline data using safe snapshot lengths and plain Python floats
        timeline = []
        timestamps_list = list(self.timestamps)
        history_snapshots = {
            state: list(self.engagement_scores_history[state])
            for state in ('concentrated', 'engaged', 'confused', 'bored')
        }
        point_count = min(
            [len(timestamps_list)] + [len(values) for values in history_snapshots.values()]
        ) if timestamps_list else 0
        start_time = float(timestamps_list[0]) if point_count else float(time.time())
        
        for i in range(point_count):
            timestamp = float(timestamps_list[i])
            timeline.append({
                'timestamp': datetime.fromtimestamp(timestamp).isoformat(),
                'elapsed_seconds': round(float(timestamp - start_time), 1),
                'scores': {
                    'concentrated': round(float(history_snapshots['concentrated'][i]), 2),
                    'engaged': round(float(history_snapshots['engaged'][i]), 2),
                    'confused': round(float(history_snapshots['confused'][i]), 2),
                    'bored': round(float(history_snapshots['bored'][i]), 2)
                }
            })
        
        # Calculate summary statistics
        summary_stats = {
            'avg_scores': {},
            'key_moments': self._find_key_moments()
        }
        
        for state in ['concentrated', 'engaged', 'confused', 'bored']:
            scores = history_snapshots[state]
            if scores:
                summary_stats['avg_scores'][state] = round(float(np.mean(scores)), 2)
        
        # Build complete data structure
        data = {
            'metadata': {
                'lecture_name': self.lecture_name,
                'start_time': self.recording_start_time.isoformat(),
                'end_time': self.recording_end_time.isoformat(),
                'duration_seconds': round(float((self.recording_end_time - self.recording_start_time).total_seconds()), 1),
                'total_data_points': len(timeline),
                'audio_file': str(audio_path.name) if audio_path else None,
                'student_id': None,  # Can be filled in later
                'course': None       # Can be filled in later
            },
            'engagement_timeline': timeline,
            'summary_statistics': summary_stats
        }
        
        # Serialize in memory first so partial JSON files are never written on error
        def _json_default(obj):
            if isinstance(obj, np.floating):
                return float(obj)
            if isinstance(obj, np.integer):
                return int(obj)
            return str(obj)
        serialized = json.dumps(data, indent=2, default=_json_default)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(serialized)
        
        return filepath
    
    def draw_overlay(self, frame):
        """Draw engagement information overlay on frame."""
        height, width = frame.shape[:2]
        
        # Create semi-transparent overlay
        overlay = frame.copy()
        
        # Get current state
        state = self.get_smoothed_state()
        color = self.colors.get(state, self.colors['neutral'])
        
        # Draw top bar with state
        cv2.rectangle(overlay, (0, 0), (width, 120), (0, 0, 0), -1)
        frame = cv2.addWeighted(overlay, 0.6, frame, 0.4, 0)
        
        # Recording indicator and elapsed time
        if self.is_recording:
            elapsed = (datetime.now() - self.recording_start_time).total_seconds()
            elapsed_str = time.strftime('%H:%M:%S', time.gmtime(elapsed))
            cv2.putText(frame, f"REC {elapsed_str}", (width - 180, 35), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)
            cv2.circle(frame, (width - 200, 28), 8, (0, 0, 255), -1)  # Red recording dot
        
        # Lecture name
        if self.lecture_name:
            cv2.putText(frame, self.lecture_name, (20, 25), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (200, 200, 200), 1)
        
        # State text (winner-takes-all)
        cv2.putText(frame, f"Primary State: {state.upper()}", (20, 55), 
                    cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2)
        
        # Emotion text
        cv2.putText(frame, f"Dominant Emotion: {self.dominant_emotion}", (20, 85), 
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
        
        # Show all engagement scores
        cv2.putText(frame, f"All Scores:", (20, 110), 
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200, 200, 200), 1)
        
        # Draw engagement score bars for all 4 states
        self._draw_engagement_bars(frame)
        
        # Draw emotion bars if we have history
        if self.emotion_history:
            self._draw_emotion_bars(frame, list(self.emotion_history[-1].items()))
        
        # Status indicator (circle in top right, next to recording indicator)
        cv2.circle(frame, (width - 30, 85), 15, color, -1)
        
        return frame
    
    def _draw_engagement_bars(self, frame):
        """Draw bars showing all 4 engagement state scores."""
        height, width = frame.shape[:2]
        bar_width = 200
        bar_height = 20
        start_x = 20
        start_y = 140
        
        states_ordered = ['concentrated', 'engaged', 'confused', 'bored']
        
        for i, state in enumerate(states_ordered):
            score = self.current_scores.get(state, 0)
            y_pos = start_y + i * (bar_height + 10)
            
            # State label
            label_color = self.colors.get(state, (255, 255, 255))
            cv2.putText(frame, f"{state.capitalize()}:", 
                       (start_x, y_pos + 15), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, label_color, 1)
            
            # Background bar
            bar_start_x = start_x + 140
            cv2.rectangle(frame, (bar_start_x, y_pos), 
                         (bar_start_x + bar_width, y_pos + bar_height), 
                         (50, 50, 50), -1)
            
            # Value bar (normalize to 0-100 scale)
            bar_length = int((score / 100) * bar_width)
            cv2.rectangle(frame, (bar_start_x, y_pos), 
                         (bar_start_x + bar_length, y_pos + bar_height), 
                         label_color, -1)
            
            # Score text
            cv2.putText(frame, f"{score:.1f}", 
                       (bar_start_x + bar_width + 10, y_pos + 15), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
    
    def _draw_emotion_bars(self, frame, emotions):
        """Draw emotion intensity bars."""
        height, width = frame.shape[:2]
        bar_width = 150
        bar_height = 15
        start_x = width - bar_width - 20
        start_y = 140
        
        for i, (emotion, value) in enumerate(emotions):
            y_pos = start_y + i * (bar_height + 5)
            
            # Background bar
            cv2.rectangle(frame, (start_x, y_pos), 
                         (start_x + bar_width, y_pos + bar_height), 
                         (50, 50, 50), -1)
            
            # Value bar
            bar_length = int((value / 100) * bar_width)
            cv2.rectangle(frame, (start_x, y_pos), 
                         (start_x + bar_length, y_pos + bar_height), 
                         (0, 255, 0), -1)
            
            # Emotion label
            cv2.putText(frame, f"{emotion}: {value:.1f}%", 
                       (start_x - 120, y_pos + 12), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
        
        return frame


def main():
    """Main function to run the engagement monitor."""
    # Parse command-line arguments
    parser = argparse.ArgumentParser(description='Student Engagement Monitor')
    parser.add_argument('--lecture', type=str, required=True,
                       help='Name of the lecture (e.g., "CS229_Lecture5")')
    parser.add_argument('--no-audio', action='store_true',
                       help='Disable audio recording')
    args = parser.parse_args()
    
    print("=" * 60)
    print("Student Engagement Monitor")
    print("=" * 60)
    print(f"\nLecture: {args.lecture}")
    print("\nEngagement States:")
    print("  🟢 CONCENTRATED: Focused and attentive")
    print("  🟡 ENGAGED: Actively interested and positive")
    print("  🟠 CONFUSED: Shows signs of confusion or uncertainty")
    print("  🔴 BORED: Low engagement, possibly distracted")
    print("\nControls:")
    print("  Press 'q' to save and quit")
    print("\nOutput:")
    print(f"  Data will be saved to: ./data/engagement/")
    if not args.no_audio:
        print(f"  Audio will be saved to: ./data/engagement/")
    print("=" * 60)
    
    # Initialize webcam
    cap = cv2.VideoCapture(0)
    
    if not cap.isOpened():
        print("\n❌ Error: Could not open webcam")
        return
    
    # Set resolution (lower = faster processing)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    
    monitor = EngagementMonitor(
        analysis_interval=30, 
        history_length=200,
        lecture_name=args.lecture
    )
    
    # Initialize audio recorder
    audio_recorder = None
    audio_filepath = None
    
    if not args.no_audio:
        # Generate audio filename
        timestamp_str = datetime.now().strftime('%Y-%m-%d_%H-%M-%S')
        if args.lecture:
            audio_filename = f"audio_{args.lecture}_{timestamp_str}.wav"
        else:
            audio_filename = f"audio_{timestamp_str}.wav"
        
        audio_filepath = Path('./data/engagement') / audio_filename
        audio_filepath.parent.mkdir(parents=True, exist_ok=True)
        
        audio_recorder = AudioRecorder(audio_filepath)
    
    # Start recording immediately
    monitor.start_recording()
    
    # Start audio recording
    audio_recording_started = False
    if audio_recorder:
        audio_recording_started = audio_recorder.start_recording()
        if not audio_recording_started:
            print("   ⚠️  Continuing without audio recording")
    
    fps_time = time.time()
    fps = 0
    
    print("\n▶️  Recording started...")
    
    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                print("\n❌ Error: Could not read frame")
                break
            
            # Flip frame horizontally for mirror view
            frame = cv2.flip(frame, 1)
            
            # Analyze frame periodically
            monitor.frame_count += 1
            if monitor.frame_count % monitor.analysis_interval == 0:
                success = monitor.analyze_frame(frame)
                if success:
                    state = monitor.get_smoothed_state()
                    scores_str = ", ".join([f"{k}: {v:.1f}" for k, v in monitor.current_scores.items()])
                    print(f"[{datetime.now().strftime('%H:%M:%S')}] Primary: {state} | {scores_str}")
            
            # Draw overlay
            frame = monitor.draw_overlay(frame)
            
            # Calculate and display FPS
            fps = 1.0 / (time.time() - fps_time)
            fps_time = time.time()
            cv2.putText(frame, f"FPS: {fps:.1f} | Press 'q' to save & quit", 
                        (10, frame.shape[0] - 10), 
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
            
            # Show frame
            cv2.imshow('Student Engagement Monitor', frame)
            
            # Exit on 'q' press
            if cv2.waitKey(1) & 0xFF == ord('q'):
                print("\n⏹️  Stopping recording...")
                break
                
    except KeyboardInterrupt:
        print("\n⏹️  Recording interrupted by user...")
    
    finally:
        # Stop audio recording
        if audio_recorder and audio_recording_started:
            print("💾 Saving audio recording...")
            audio_saved = audio_recorder.stop_recording()
            audio_recorder.cleanup()
            if not audio_saved:
                audio_filepath = None
        
        # Save engagement data
        print("💾 Saving engagement data...")
        try:
            filepath = monitor.export_data(audio_path=audio_filepath)
            print(f"✅ Data saved successfully to:")
            print(f"   {filepath}")
            
            if audio_filepath and audio_saved:
                print(f"✅ Audio saved successfully to:")
                print(f"   {audio_filepath}")
            
            print(f"\n📊 Summary:")
            print(f"   Duration: {(monitor.recording_end_time - monitor.recording_start_time).total_seconds():.1f} seconds")
            print(f"   Data points: {len(list(monitor.timestamps))}")
            if monitor.current_scores:
                print(f"   Average scores:")
                for state, scores in monitor.engagement_scores_history.items():
                    if scores:
                        print(f"     {state.capitalize()}: {np.mean(list(scores)):.2f}")
        except Exception as e:
            print(f"❌ Error saving data: {e}")
        
        # Cleanup
        cap.release()
        cv2.destroyAllWindows()
        print("\n✓ Monitor stopped.\n")


if __name__ == "__main__":
    main()


