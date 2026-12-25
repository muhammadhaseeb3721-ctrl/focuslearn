---
title: FocusLearn API
sdk: gradio
app_file: api_server.py
---
# FocusLearn

FocusLearn provides lecture transcripts, engagement review, targeted practice
questions, personalised notes, and teacher analytics.

## Run the website on Windows

The website uses the existing React frontend and Flask API; do not launch a separate desktop `main.py`.

Terminal 1 (API server):

```powershell
$env:FOCUSLEARN_FACULTY_PASSCODE = "choose-a-private-faculty-code"
.\venv\Scripts\python.exe api_server.py
```

Terminal 2 (website):

```powershell
cd frontend
npm run dev -- --host 0.0.0.0
```

The website opens at the Vite URL shown in the terminal. Account and report data are stored centrally by the API server in SQLite. See [`SETUP.md`](./SETUP.md) for connecting multiple laptops to one shared server and other configuration details.

## Live classrooms and shared materials

Teachers can create a class and share its code with students. A room supports up
to six people, including the teacher. Teachers can start a two-way camera/mic
class and upload MP4/WebM recordings (up to 250 MB) or PDF notes (up to 25 MB).
Students who join with the class code can attend live sessions and view those
materials.

Class metadata is stored in the API server's SQLite database. Uploaded files
are stored under `data/classroom_uploads`; back up that folder along with the
database. Live media uses direct browser-to-browser WebRTC connections. The
app uses Google's public STUN service for network discovery; audio/video is not
relayed through Google or the Flask API. HTTPS is required for camera/mic access
when opening the site from another laptop. Some networks require a separately
configured TURN server, which is not included.

During a live class, teachers can enable a 30-second demo absence limit
(otherwise it is 10 minutes), review student camera/away timers, and push a
PDF or question. Students' face landmarks are analyzed in their browser only;
landmarks are not sent to the server. Live video is shared with class peers
over WebRTC but is not recorded. The browser downloads the MediaPipe runtime
from jsDelivr and the model from Google's public storage. Blink, movement, and
drowsiness checks are estimates, not identity verification, and may be wrong.
Automatic ABSENT flags are marked for teacher review. Teachers can also push an
uploaded video into the live room. Student video watch time counts only while
playback advances in a visible, focused tab; video activity and participation
scores are shown in the live attendance table. Students may optionally select
a self-reported check-in (for example, focused, confused, bored, happy, worried,
or angry); teachers see the latest selection and its time. These feelings are
not inferred from faces, and check-ins are not required. PDF reading time counts
only while its tab is focused; scrolling/progress and task submissions also
feed the estimated participation score. Video activity and check-ins are stored
with the live-class run.

The Engagement Monitor keeps a check-in panel and percentage bars beside its
lecture/video view. The bars summarize the student's optional check-in history;
they are not facial-expression detection. Confused/bored report moments are
created only when the student selects those check-ins, not from simulated
camera readings.

Teachers can rename classes and archive/restore them. Archived classes are
hidden from students while their uploaded files and classroom records remain
stored. The faculty results table also supports editing report scores, topics,
timestamps, notes, and transcript, or deleting a selected report.
Teachers can permanently delete a mistakenly uploaded recorded video from its
class resource list after confirming the action; its file and access link are
removed. This control does not delete PDF notes.

