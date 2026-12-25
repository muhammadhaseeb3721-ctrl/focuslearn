# FocusLearn Backend Setup Guide

## Quick Start

### 1. Install Dependencies

A virtual environment has been created. To install dependencies:

```bash
source venv/bin/activate
pip install -r requirements.txt
```

Or use the simplified install (core dependencies only):
```bash
source venv/bin/activate
pip install flask flask-cors google-genai python-dotenv
```

**Note:** Some dependencies like `opencv-python`, `deepface`, and `pyaudio` may require additional system libraries. Install them as needed for full functionality.

### 2. Set Up Environment Variables

Create a `.env` file in the root directory:

```bash
GEMINI_API_KEY=your_actual_gemini_api_key_here
```

Get your API key from Google AI Studio: https://aistudio.google.com/apikey

### 3. Start the API Server

**Option 1: Using the startup script**
```bash
./start_api.sh
```

**Option 2: Manual start**
```bash
source venv/bin/activate
python3 api_server.py
```

The API will be available at `http://localhost:8000`

### 4. Test the API

Check if the server is running:
```bash
curl http://localhost:8000/api/health
```

You should see:
```json
{"status": "healthy", "sessions": 0}
```

## Frontend Integration

The frontend connects to `http://localhost:8000` by default.

## Website accounts and shared class reports

The React website now opens with account registration/sign-in. Student and teacher routes are role-protected by the Flask API. Student accounts require a unique roll number. Teacher registration requires a server-side faculty passcode.

Set the passcode in PowerShell before starting the API:

```powershell
$env:FOCUSLEARN_FACULTY_PASSCODE = "choose-a-private-faculty-code"
.\venv\Scripts\python.exe api_server.py
```

The API stores accounts and lecture reports in `data/focuslearn.sqlite3` on the API server. To share class data across laptops, run **one** API server on a shared host and point every browser to that same server. Do not run a separate API server/database on every laptop.

For Vite development, create `frontend/.env.local` on each client with the shared server URL:

```dotenv
VITE_API_URL=http://192.168.1.25:8000
```

Replace the example address with the API server's reachable address. Restart Vite after changing the file. For deployment over the internet, use HTTPS for the website and API; browsers require a secure context for camera/microphone access. Keep the faculty passcode private and configure it only on the API server.

Student reports appear in the faculty dashboard after the student ends a session. Quiz results and generated lecture notes update that saved report. Engagement readings currently show a simulated preview in the website; do not treat them as validated emotion or attention measurements.

## Live classrooms and uploaded materials

Teachers create a class in the faculty dashboard and share its generated code
with students. Students enter that code in their dashboard to access the class.
Each live room supports up to six people total (teacher included); participants
grant camera/microphone access when joining. Teachers can upload MP4/WebM
recordings up to 250 MB and PDF notes up to 25 MB. Joined students can play
recordings and open the PDFs.

The API server stores files in `data/classroom_uploads`, beside its SQLite
database. Back up both locations, and use the same shared API host for every
laptop. Live audio/video is peer-to-peer with Google's public STUN service used
only for network discovery; the media itself does not pass through the Flask
server. Some networks may need a TURN service, which this demo does not include.
Browsers require HTTPS for camera/microphone access from other devices (localhost
is allowed for local testing).

While a student is in a live room with the camera on, MediaPipe checks face
presence, eye blinks, head movement, and possible drowsiness locally in that
browser. Video and face landmarks are not sent to or stored by the API; only
status and aggregate metrics are sent. Live video is shared with class peers
over WebRTC but is not recorded. The browser loads the MediaPipe runtime from
jsDelivr and its model from Google's public storage, so those hosts must be
reachable. These checks are heuristic, are not identity verification, and may
produce false positives. A 15-second no-movement result can flag a
suspected static image; automatic ABSENT decisions are shown for teacher review.
Teachers can switch between a 30-second demo threshold and the normal 10-minute
absence threshold. PDF reading time counts while the reader tab is focused,
and scrolling plus live task submissions are included in an estimated
participation score.

Teachers can rename or archive/restore classes from the classroom list.
Archiving stops any live session and hides the class and its files from
students; it retains the class's files, attendance, tasks, and membership data.
Signed student file links are denied after archive, while teachers can still
open retained resources. In Student results, faculty can edit report scores,
topics, flagged timestamps, notes, and transcript, or permanently delete one
selected report. Student identity and original report date are not editable.

## Local AI fallback on Windows

The Ask Questions feature falls back to a local Ollama model if Gemini is unavailable. This does not require Gemini billing, but the model uses your computer's resources.

1. Install Ollama for Windows from [ollama.com/download](https://ollama.com/download).
2. In PowerShell, download the model if it is not already installed:
   ```powershell
   ollama pull gemma4:e2b
   ```
3. Keep Ollama running, then restart the FocusLearn backend:
   ```powershell
   cd "C:\Users\Muhammad Haris\Downloads\Focus Learn Code File"
   .\venv\Scripts\python.exe api_server.py
   ```

The app tries Gemini first and automatically uses Ollama if Gemini fails. If Ollama is unavailable, the chat displays setup instructions.

## Troubleshooting

### Virtual Environment Issues
If you get "command not found" errors:
```bash
python3 -m venv venv
source venv/bin/activate
```

### Missing Dependencies
Some packages may require system libraries:
- `opencv-python`: May need `brew install opencv` on macOS
- `pyaudio`: May need `brew install portaudio` on macOS
- `deepface`: Requires TensorFlow and other ML libraries

For basic API functionality, you only need:
- `flask`
- `flask-cors`
- `google-genai`
- `python-dotenv`

### API Key Issues
Make sure your `.env` file is in the root directory and contains:
```
GEMINI_API_KEY=your_gemini_api_key_here
```

## Next Steps

1. ✅ Install dependencies (in progress)
2. ⏳ Set up `.env` file with your API key
3. ⏳ Start the API server
4. ⏳ Test the frontend connection

