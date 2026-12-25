from datetime import datetime, timedelta, timezone
import io
import os
import tempfile
import unittest
from pathlib import Path

TEST_ROOT = tempfile.TemporaryDirectory()
os.environ['FOCUSLEARN_DB_PATH'] = str(Path(TEST_ROOT.name) / 'initial.sqlite3')
os.environ['FOCUSLEARN_UPLOAD_DIR'] = str(Path(TEST_ROOT.name) / 'initial_uploads')
os.environ['FOCUSLEARN_FACULTY_PASSCODE'] = 'classroom-test-passcode'

import api_server


class ClassroomApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        root = Path(self.temp_dir.name)
        api_server.WEB_DATABASE_PATH = root / 'focuslearn.sqlite3'
        api_server.CLASSROOM_UPLOAD_DIR = root / 'uploads'
        api_server.CLASSROOM_UPLOAD_DIR.mkdir()
        api_server.initialize_web_database()
        api_server.app.config['TESTING'] = True
        self.client = api_server.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def register(self, name, email, role, roll_number=None):
        data = {
            'full_name': name,
            'email': email,
            'role': role,
            'password': 'classroom-test-password',
        }
        if roll_number:
            data['roll_number'] = roll_number
        if role == 'teacher':
            data['faculty_code'] = 'classroom-test-passcode'
        response = self.client.post('/api/auth/register', json=data)
        self.assertEqual(response.status_code, 201, response.get_json())
        account = response.get_json()
        return account, {'Authorization': f"Bearer {account['token']}"}

    def create_classroom(self, headers):
        response = self.client.post(
            '/api/classrooms', headers=headers, json={'title': 'Software Engineering'}
        )
        self.assertEqual(response.status_code, 201, response.get_json())
        return response.get_json()['classroom']

    def test_class_codes_enforce_teacher_and_student_access(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        _, outsider_headers = self.register(
            'Outsider', 'outsider@example.test', 'student', 'F10000002'
        )
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']

        self.assertEqual(
            self.client.get(
                f'/api/classrooms/{classroom_id}', headers=outsider_headers
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                '/api/classrooms/join',
                headers=student_headers,
                json={'code': classroom['code'].lower()},
            ).status_code,
            200,
        )
        joined = self.client.get(
            f'/api/classrooms/{classroom_id}', headers=student_headers
        )
        self.assertEqual(joined.status_code, 200)
        self.assertNotIn('code', joined.get_json()['classroom'])
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/live',
                headers=student_headers,
                json={'is_live': True},
            ).status_code,
            403,
        )

    def test_uploads_and_signed_links_are_limited_to_class_members(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        _, outsider_headers = self.register(
            'Outsider', 'outsider@example.test', 'student', 'F10000002'
        )
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']
        self.client.post(
            '/api/classrooms/join',
            headers=student_headers,
            json={'code': classroom['code']},
        )

        pdf_response = self.client.post(
            f'/api/classrooms/{classroom_id}/resources',
            headers=teacher_headers,
            data={
                'type': 'pdf',
                'title': 'Lecture notes',
                'file': (io.BytesIO(b'%PDF-1.7\\nnotes'), 'notes.pdf'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(pdf_response.status_code, 201, pdf_response.get_json())
        pdf = pdf_response.get_json()['resource']
        link_response = self.client.post(
            f"/api/classrooms/{classroom_id}/resources/{pdf['id']}/link",
            headers=student_headers,
            json={},
        )
        self.assertEqual(link_response.status_code, 200)
        file_response = self.client.get(link_response.get_json()['path'])
        self.assertEqual(file_response.status_code, 200)
        self.assertTrue(file_response.data.startswith(b'%PDF-'))
        file_response.close()

        video_bytes = bytes(range(128))
        video_response = self.client.post(
            f'/api/classrooms/{classroom_id}/resources',
            headers=teacher_headers,
            data={
                'type': 'video',
                'title': 'Recorded lecture',
                'file': (io.BytesIO(video_bytes), 'lecture.mp4'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(video_response.status_code, 201, video_response.get_json())
        video = video_response.get_json()['resource']
        video_link = self.client.post(
            f"/api/classrooms/{classroom_id}/resources/{video['id']}/link",
            headers=student_headers,
            json={},
        ).get_json()['path']
        ranged_video = self.client.get(video_link, headers={'Range': 'bytes=0-9'})
        self.assertEqual(ranged_video.status_code, 206)
        self.assertEqual(ranged_video.data, video_bytes[:10])
        ranged_video.close()

        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/resources',
                headers=student_headers,
                data={'type': 'pdf'},
                content_type='multipart/form-data',
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/classrooms/{classroom_id}/resources/{pdf['id']}/link",
                headers=outsider_headers,
                json={},
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.get(f"/api/classrooms/resources/{pdf['id']}/file?token=invalid").status_code,
            403,
        )
        with api_server.get_web_database() as connection:
            video_row = connection.execute(
                'SELECT stored_name FROM web_classroom_resources WHERE id = ?',
                (video['id'],),
            ).fetchone()
        video_path = api_server.CLASSROOM_UPLOAD_DIR / video_row['stored_name']
        self.assertEqual(
            self.client.delete(
                f'/api/classrooms/{classroom_id}/resources/{video["id"]}',
                headers=student_headers,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(
                f'/api/classrooms/{classroom_id}/resources/{pdf["id"]}',
                headers=teacher_headers,
            ).status_code,
            400,
        )
        deleted_video = self.client.delete(
            f'/api/classrooms/{classroom_id}/resources/{video["id"]}',
            headers=teacher_headers,
        )
        self.assertEqual(deleted_video.status_code, 200, deleted_video.get_json())
        self.assertFalse(video_path.exists())
        self.assertEqual(self.client.get(video_link).status_code, 404)

    def test_live_room_signaling_capacity_and_stale_host_cleanup(self):
        teacher, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']
        students = []
        for index in range(6):
            account, headers = self.register(
                f'Student {index}', f'student{index}@example.test', 'student',
                f'F1000000{index}',
            )
            students.append((account, headers))
            self.client.post(
                '/api/classrooms/join',
                headers=headers,
                json={'code': classroom['code']},
            )

        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/live',
                headers=teacher_headers,
                json={'is_live': True},
            ).status_code,
            200,
        )
        for _, headers in students[:5]:
            self.assertEqual(
                self.client.post(
                    f'/api/classrooms/{classroom_id}/presence',
                    headers=headers,
                    json={},
                ).status_code,
                200,
            )
        full_response = self.client.post(
            f'/api/classrooms/{classroom_id}/presence',
            headers=students[5][1],
            json={},
        )
        self.assertEqual(full_response.status_code, 409)

        signal_response = self.client.post(
            f'/api/classrooms/{classroom_id}/signals',
            headers=teacher_headers,
            json={
                'recipient_id': students[0][0]['user']['id'],
                'type': 'offer',
                'payload': {'sdp': 'offer'},
            },
        )
        self.assertEqual(signal_response.status_code, 201)
        signals = self.client.get(
            f'/api/classrooms/{classroom_id}/signals?after=0',
            headers=students[0][1],
        ).get_json()['signals']
        self.assertEqual(signals[0]['payload']['sdp'], 'offer')

        with api_server.get_web_database() as connection:
            connection.execute(
                'UPDATE web_classroom_presence SET last_seen_at = ? '
                'WHERE classroom_id = ? AND user_id = ?',
                ('2000-01-01T00:00:00+00:00', classroom_id, teacher['user']['id']),
            )
        student_classes = self.client.get(
            '/api/classrooms', headers=students[0][1]
        ).get_json()['classrooms']
        self.assertFalse(student_classes[0]['isLive'])
        with api_server.get_web_database() as connection:
            ended_run = connection.execute('''
                SELECT r.ended_at FROM web_classroom_runs r
                JOIN web_classroom_settings s ON s.current_run_id = r.id
                WHERE s.classroom_id = ?
            ''', (classroom_id,)).fetchone()
        self.assertIsNotNone(ended_run['ended_at'])

    def test_live_attendance_demo_threshold_and_classroom_participation(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        _, outsider_headers = self.register(
            'Outsider', 'outsider@example.test', 'student', 'F10000002'
        )
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']
        self.client.post(
            '/api/classrooms/join',
            headers=student_headers,
            json={'code': classroom['code']},
        )
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/live',
                headers=teacher_headers,
                json={'is_live': True},
            ).status_code,
            200,
        )
        settings_response = self.client.post(
            f'/api/classrooms/{classroom_id}/settings',
            headers=teacher_headers,
            json={'demo_mode': True},
        )
        self.assertEqual(settings_response.status_code, 200)
        self.assertEqual(settings_response.get_json()['classroom']['absenceThresholdSeconds'], 30)

        telemetry = {
            'camera_on': False,
            'face_present': False,
            'live_status': 'camera_off',
            'eyes_closed_seconds': 0,
            'blink_count': 0,
            'movement_score': 0,
        }
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/telemetry',
                headers=student_headers,
                json=telemetry,
            ).status_code,
            200,
        )
        with api_server.get_web_database() as connection:
            connection.execute(
                'UPDATE web_classroom_attendance SET last_update_at = ? '
                'WHERE classroom_id = ?',
                ('2000-01-01T00:00:00+00:00', classroom_id),
            )
        attendance_response = self.client.post(
            f'/api/classrooms/{classroom_id}/telemetry',
            headers=student_headers,
            json=telemetry,
        )
        self.assertEqual(attendance_response.status_code, 200)
        attendance_result = attendance_response.get_json()
        self.assertEqual(attendance_result['attendanceStatus'], 'ABSENT')
        self.assertTrue(attendance_result['reviewRequired'])

        with api_server.get_web_database() as connection:
            connection.execute('''
                UPDATE web_classroom_attendance
                SET attendance_status = 'PRESENT', absence_seconds = 0,
                    last_update_at = ?
                WHERE classroom_id = ?
            ''', (datetime.now(timezone.utc).isoformat(), classroom_id))
        spoof_response = self.client.post(
            f'/api/classrooms/{classroom_id}/telemetry',
            headers=student_headers,
            json={
                'camera_on': True,
                'face_present': True,
                'live_status': 'spoof',
                'eyes_closed_seconds': 0,
                'blink_count': 0,
                'movement_score': 0,
                'status_detail': 'Static image suspected.',
            },
        )
        self.assertEqual(spoof_response.get_json()['attendanceStatus'], 'ABSENT')

        self.client.post(
            f'/api/classrooms/{classroom_id}/settings',
            headers=teacher_headers,
            json={'demo_mode': False},
        )
        with api_server.get_web_database() as connection:
            connection.execute('''
                UPDATE web_classroom_attendance
                SET attendance_status = 'PRESENT', absence_seconds = 0,
                    live_status = 'camera_off', last_update_at = ?
                WHERE classroom_id = ?
            ''', (
                (datetime.now(timezone.utc) - timedelta(seconds=31)).isoformat(),
                classroom_id,
            ))
        normal_limit_response = self.client.get(
            f'/api/classrooms/{classroom_id}/attendance',
            headers=teacher_headers,
        )
        self.assertEqual(normal_limit_response.get_json()['thresholdSeconds'], 600)
        self.assertEqual(
            normal_limit_response.get_json()['students'][0]['attendanceStatus'],
            'PRESENT',
        )
        with api_server.get_web_database() as connection:
            connection.execute(
                'UPDATE web_classroom_attendance SET last_update_at = ? '
                'WHERE classroom_id = ?',
                ((datetime.now(timezone.utc) - timedelta(minutes=11)).isoformat(), classroom_id),
            )
        expired_limit_response = self.client.get(
            f'/api/classrooms/{classroom_id}/attendance',
            headers=teacher_headers,
        )
        self.assertEqual(
            expired_limit_response.get_json()['students'][0]['attendanceStatus'],
            'ABSENT',
        )

        question_response = self.client.post(
            f'/api/classrooms/{classroom_id}/tasks',
            headers=teacher_headers,
            json={'type': 'question', 'prompt': 'What is encapsulation?'},
        )
        self.assertEqual(question_response.status_code, 201)
        question_id = question_response.get_json()['task']['id']
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/tasks/{question_id}/submit',
                headers=student_headers,
                json={'answer': 'Bundling data and methods together.'},
            ).status_code,
            200,
        )

        pdf_response = self.client.post(
            f'/api/classrooms/{classroom_id}/resources',
            headers=teacher_headers,
            data={
                'type': 'pdf',
                'title': 'Reading',
                'file': (io.BytesIO(b'%PDF-1.7\\nnotes'), 'reading.pdf'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(pdf_response.status_code, 201, pdf_response.get_json())
        pdf_id = pdf_response.get_json()['resource']['id']
        pdf_task_response = self.client.post(
            f'/api/classrooms/{classroom_id}/tasks',
            headers=teacher_headers,
            json={'type': 'pdf', 'resource_id': pdf_id},
        )
        self.assertEqual(pdf_task_response.status_code, 201)
        pdf_task_id = pdf_task_response.get_json()['task']['id']
        reading_response = self.client.post(
            f'/api/classrooms/{classroom_id}/tasks/{pdf_task_id}/reading',
            headers=student_headers,
            json={'active_seconds': 10, 'scrolled': True, 'progress_pct': 85},
        )
        self.assertTrue(reading_response.get_json()['isRead'])

        student_tasks = self.client.get(
            f'/api/classrooms/{classroom_id}/tasks',
            headers=student_headers,
        ).get_json()['tasks']
        self.assertTrue(next(task for task in student_tasks if task['id'] == pdf_task_id)['reading']['isRead'])
        self.assertEqual(
            self.client.get(
                f'/api/classrooms/{classroom_id}/tasks',
                headers=outsider_headers,
            ).status_code,
            404,
        )
        teacher_attendance = self.client.get(
            f'/api/classrooms/{classroom_id}/attendance',
            headers=teacher_headers,
        )
        self.assertEqual(teacher_attendance.status_code, 200, teacher_attendance.get_json())
        student_status = teacher_attendance.get_json()['students'][0]
        self.assertEqual(student_status['attendanceStatus'], 'ABSENT')
        self.assertEqual(student_status['pdfReadCount'], 1)
        self.assertEqual(student_status['taskSubmittedCount'], 1)

    def test_live_video_progress_and_optional_student_checkins(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']
        self.client.post(
            '/api/classrooms/join',
            headers=student_headers,
            json={'code': classroom['code']},
        )
        self.client.post(
            f'/api/classrooms/{classroom_id}/live',
            headers=teacher_headers,
            json={'is_live': True},
        )
        upload = self.client.post(
            f'/api/classrooms/{classroom_id}/resources',
            headers=teacher_headers,
            data={
                'type': 'video',
                'title': 'Live lecture video',
                'file': (io.BytesIO(bytes(range(128))), 'live-lecture.mp4'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(upload.status_code, 201, upload.get_json())
        video_id = upload.get_json()['resource']['id']
        video_url = f'/api/classrooms/{classroom_id}/live-video'
        self.assertEqual(
            self.client.post(
                video_url,
                headers=student_headers,
                json={'resource_id': video_id},
            ).status_code,
            403,
        )
        pushed = self.client.post(
            video_url,
            headers=teacher_headers,
            json={'resource_id': video_id},
        )
        self.assertEqual(pushed.status_code, 200, pushed.get_json())
        self.assertEqual(
            self.client.get(video_url, headers=student_headers)
            .get_json()['liveVideo']['resourceId'],
            video_id,
        )

        checkin = self.client.post(
            f'/api/classrooms/{classroom_id}/checkins',
            headers=student_headers,
            json={'state': 'confused'},
        )
        self.assertEqual(checkin.status_code, 201, checkin.get_json())
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/checkins',
                headers=student_headers,
                json={'state': 'static_photo'},
            ).status_code,
            400,
        )
        self.client.post(
            f'/api/classrooms/{classroom_id}/checkins',
            headers=student_headers,
            json={'state': 'engaged'},
        )
        student_checkins = self.client.get(
            f'/api/classrooms/{classroom_id}/checkins',
            headers=student_headers,
        )
        self.assertEqual(student_checkins.status_code, 200, student_checkins.get_json())
        self.assertEqual(student_checkins.get_json()['count'], 2)
        self.assertEqual(student_checkins.get_json()['scores'], {'confused': 50.0, 'engaged': 50.0})
        self.assertEqual(student_checkins.get_json()['latestState'], 'engaged')
        progress = self.client.post(
            f'/api/classrooms/{classroom_id}/video-progress',
            headers=student_headers,
            json={
                'resource_id': video_id,
                'active_seconds': 10,
                'position_seconds': 80,
                'duration_seconds': 100,
            },
        )
        self.assertEqual(progress.status_code, 200, progress.get_json())
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/video-progress',
                headers=student_headers,
                json={
                    'resource_id': video_id,
                    'active_seconds': 16,
                    'position_seconds': 80,
                    'duration_seconds': 100,
                },
            ).status_code,
            400,
        )

        attendance = self.client.get(
            f'/api/classrooms/{classroom_id}/attendance',
            headers=teacher_headers,
        )
        self.assertEqual(attendance.status_code, 200, attendance.get_json())
        student = attendance.get_json()['students'][0]
        self.assertEqual(student['reportedFeeling'], 'engaged')
        self.assertEqual(student['checkinScores'], {'confused': 50.0, 'engaged': 50.0})
        self.assertEqual(student['checkinCount'], 2)
        self.assertEqual(student['videoWatchSeconds'], 10)
        self.assertTrue(student['videoWatched'])

    def test_teacher_can_edit_and_delete_student_reports(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        _, outsider_headers = self.register(
            'Outsider', 'outsider@example.test', 'student', 'F10000002'
        )
        saved = self.client.post(
            '/api/student/reports',
            headers=student_headers,
            json={
                'session_id': 'student-session-1',
                'focus_pct': 42,
                'confused_moments': 2,
                'quiz_score': 60,
                'weak_topics': ['functions'],
                'flagged_timestamps': [{'timestamp': '01:20', 'topic': 'functions'}],
                'notes': 'Original notes',
                'transcript': 'Original transcript',
            },
        )
        self.assertEqual(saved.status_code, 201)
        report_id = saved.get_json()['reportId']

        updated = self.client.patch(
            f'/api/teacher/reports/{report_id}',
            headers=teacher_headers,
            json={
                'focus_pct': 88.5,
                'confused_moments': 1,
                'quiz_score': 95,
                'weak_topics': ['loops', 'conditions'],
                'flagged_timestamps': [{'timestamp': '02:30', 'state': 'Confused'}],
                'notes': 'Reviewed notes',
                'transcript': 'Reviewed transcript',
            },
        )
        self.assertEqual(updated.status_code, 200, updated.get_json())
        report = self.client.get(
            '/api/teacher/analytics', headers=teacher_headers
        ).get_json()['reports'][0]
        self.assertEqual(report['focusPct'], 88.5)
        self.assertEqual(report['confusedMoments'], 1)
        self.assertEqual(report['quizScore'], 95)
        self.assertEqual(report['weakTopics'], ['loops', 'conditions'])
        self.assertEqual(report['flaggedTimestamps'][0]['timestamp'], '02:30')
        self.assertEqual(report['notes'], 'Reviewed notes')
        self.assertEqual(report['transcript'], 'Reviewed transcript')

        invalid_score = self.client.patch(
            f'/api/teacher/reports/{report_id}',
            headers=teacher_headers,
            json={'quiz_score': 101},
        )
        self.assertEqual(invalid_score.status_code, 400)
        self.assertEqual(
            self.client.delete(
                f'/api/teacher/reports/{report_id}',
                headers=outsider_headers,
            ).status_code,
            403,
        )
        deleted = self.client.delete(
            f'/api/teacher/reports/{report_id}',
            headers=teacher_headers,
        )
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(
            self.client.get(
                '/api/teacher/analytics', headers=teacher_headers
            ).get_json()['reports'],
            [],
        )

    def test_teacher_can_rename_archive_and_restore_class_without_losing_records(self):
        _, teacher_headers = self.register('Teacher', 'teacher@example.test', 'teacher')
        _, student_headers = self.register(
            'Student', 'student@example.test', 'student', 'F10000001'
        )
        _, other_teacher_headers = self.register('Other Teacher', 'other@example.test', 'teacher')
        classroom = self.create_classroom(teacher_headers)
        classroom_id = classroom['id']
        self.client.post(
            '/api/classrooms/join',
            headers=student_headers,
            json={'code': classroom['code']},
        )
        resource = self.client.post(
            f'/api/classrooms/{classroom_id}/resources',
            headers=teacher_headers,
            data={
                'type': 'pdf',
                'title': 'Kept reading',
                'file': (io.BytesIO(b'%PDF-1.7\\nkept'), 'kept.pdf'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(resource.status_code, 201)
        resource_id = resource.get_json()['resource']['id']
        student_resource_link = self.client.post(
            f'/api/classrooms/{classroom_id}/resources/{resource_id}/link',
            headers=student_headers,
            json={},
        ).get_json()['path']
        teacher_resource_link = self.client.post(
            f'/api/classrooms/{classroom_id}/resources/{resource_id}/link',
            headers=teacher_headers,
            json={},
        ).get_json()['path']
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/live',
                headers=teacher_headers,
                json={'is_live': True},
            ).status_code,
            200,
        )

        renamed = self.client.patch(
            f'/api/classrooms/{classroom_id}',
            headers=teacher_headers,
            json={'title': 'Renamed class'},
        )
        self.assertEqual(renamed.status_code, 200)
        archived = self.client.post(
            f'/api/classrooms/{classroom_id}/archive',
            headers=teacher_headers,
            json={'is_archived': True},
        )
        self.assertEqual(archived.status_code, 200)
        archived_class = archived.get_json()['classroom']
        self.assertTrue(archived_class['isArchived'])
        self.assertFalse(archived_class['isLive'])
        self.assertEqual(len(archived_class['resources']), 1)
        self.assertEqual(
            self.client.get('/api/classrooms', headers=student_headers).get_json()['classrooms'],
            [],
        )
        self.assertEqual(
            self.client.get(
                f'/api/classrooms/{classroom_id}', headers=student_headers
            ).status_code,
            404,
        )
        archived_status = self.client.get(
            f'/api/classrooms/{classroom_id}/status',
            headers=student_headers,
        )
        self.assertEqual(archived_status.status_code, 200)
        self.assertTrue(archived_status.get_json()['isArchived'])
        self.assertFalse(archived_status.get_json()['isLive'])
        self.assertEqual(self.client.get(student_resource_link).status_code, 404)
        teacher_file = self.client.get(teacher_resource_link)
        self.assertEqual(teacher_file.status_code, 200)
        teacher_file.close()
        self.assertEqual(
            self.client.post(
                f'/api/classrooms/{classroom_id}/archive',
                headers=other_teacher_headers,
                json={'is_archived': True},
            ).status_code,
            404,
        )
        with api_server.get_web_database() as connection:
            retained_resource_count = connection.execute(
                'SELECT COUNT(*) AS count FROM web_classroom_resources WHERE classroom_id = ?',
                (classroom_id,),
            ).fetchone()['count']
            ended_run = connection.execute(
                'SELECT ended_at FROM web_classroom_runs WHERE classroom_id = ?',
                (classroom_id,),
            ).fetchone()
        self.assertEqual(retained_resource_count, 1)
        self.assertIsNotNone(ended_run['ended_at'])

        restored = self.client.post(
            f'/api/classrooms/{classroom_id}/archive',
            headers=teacher_headers,
            json={'is_archived': False},
        )
        self.assertFalse(restored.get_json()['classroom']['isArchived'])
        student_classes = self.client.get(
            '/api/classrooms', headers=student_headers
        ).get_json()['classrooms']
        self.assertEqual(student_classes[0]['title'], 'Renamed class')


if __name__ == '__main__':
    unittest.main()
