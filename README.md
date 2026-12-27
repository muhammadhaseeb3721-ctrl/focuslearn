---
title: FocusLearn API
sdk: gradio
app_file: api_server.py
---

# FocusLearn — AI-Powered Learning & Live Classroom Companion

**Course:** Software Engineering (CLO-4 Project-Based Learning)  
**Institution:** National University of Technology (NUTECH), Islamabad — Batch CS25-A (Semester 3)  
**Instructor:** Mr. Naveed Yousuf  

---

## Live Links
* **Live Web Application (Vercel Frontend):** https://vercel.app
* **GitHub Repository:** https://github.com

---

## Project Overview
**FocusLearn** is a full-stack, privacy-first web platform that unifies peer-to-peer live classrooms and AI-assisted personal study into one role-protected system:
1. **Live WebRTC Classrooms (Camera Signals Mode):** Direct unrecorded P2P video/audio rooms (up to 6 peers), live PDF/video sharing, in-class question tasks, an 8-column real-time teacher roster, and browser-side **MediaPipe Face Landmarker** liveness detection enforced by a **15-second static/no-face absence rule**.
2. **Personal Study Engagement Monitor (Session Signals Mode):** Smart-board voice lectures and local media playback paired with backend **DeepFace** frame analysis tracking *Concentrated, Engaged, Confused,* and *Bored* states in real time.
3. **Dual-Engine AI Study Companion:** Generates lecture summaries, practice MCQs, and interactive Q&A via **Gemini 2.5 Flash** with automatic local **Ollama (`gemma4:e2b`)** fallback.
4. **Synchronized Analytics & Reports:** SQLite persistence (`focuslearn.sqlite3`) powering Student Reports (with CSV/JSON export) and Faculty Difficult-Topic Dashboards.

---

## Tech Stack
* **Frontend:** React 18, Vite, Tailwind CSS, Recharts, MediaPipe Tasks Vision, WebRTC, PDF.js (Deployed on **Vercel**)
* **Backend & AI:** Python Flask, SQLite 3, DeepFace, OpenCV, SpeechRecognition, Google Gemini 2.5 Flash, Ollama (Deployed on **Hugging Face Spaces**)

---

## Project Team (CS25-A)

| S.No. | Name | Roll Number | Role |
| :--- | :--- | :--- | :--- |
| 1 | Muhammad Haseeb | F25605109 | Lead Developer: Architecture, Full-Stack Integration, DeepFace & MediaPipe Pipeline |
| 2 | Hassan Abdullah | F25605130 | WebRTC Live Classroom Engine & Real-Time Signaling |
| 3 | Abdul Manan | F25605143 | Backend API (Flask & SQLite), Auth & Faculty Passcode Security |
| 4 | Hanzalah Ahmad Abbasi | F25605155 | AI Study Companion (Gemini 2.5 Flash & Ollama Summaries, MCQs & Q&A) |
| 5 | Umar Farooq | F25605111 | Frontend UI/UX Design, Student & Teacher Analytics Dashboards |

---

## Local Execution Instructions
```bash
# 1. Start Backend API Server
python api_server.py

# 2. Start Frontend Web App
cd frontend
npm install
npm run dev
```
