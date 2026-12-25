# Software Requirements Specification (SRS)

**IEEE Std 830-1998 Compliant — Project-Based Learning (CLO-4) Deliverable**

---

| Document Metadata | Details |
| :--- | :--- |
| **Institution** | National University of Technology (NUTECH), Islamabad |
| **Department** | Department of Computer Science |
| **Course** | Software Engineering |
| **Batch / Semester** | CS25-A / Semester 3 |
| **Assessment** | CLO-4 Project-Based Learning (PBL) — 10 Marks |
| **Course Instructor** | Mr. Naveed Yousuf |
| **Assigned Date** | 16 December 2026 |
| **Submission Deadline** | 30 December 2026 (Before 11:59 PM) |
| **Project Title** | **FocusLearn — AI-Powered Learning & Live Classroom Companion** |
| **Document Version** | 2.0 (Final Release Specification) |
| **Document Date** | 25 December 2026 |

---

### Project Team & Assigned Contributions

| S.No. | Team Member | Roll Number | Role & Primary Responsibilities |
| :---: | :--- | :---: | :--- |
| 1 | **Muhammad Haseeb** | F25605109 | **Lead Developer:** System Architecture, Full-Stack Integration, AI Engagement & Liveness Pipeline (DeepFace & MediaPipe) |
| 2 | **Hassan Abdullah** | — | WebRTC Live Classroom Engine, Peer-to-Peer Video/Audio Rooms & Real-Time Socket/Signaling Sync |
| 3 | **Abdul Manan** | — | Backend API Development (Flask & SQLite), Authentication & Faculty Passcode Security |
| 4 | **Hanzalah Ahmad Abbasi** | — | AI Study Companion Integration (Gemini 2.5 Flash & Ollama Summaries, MCQs & Q&A) |
| 5 | **Umar Farooq** | — | Frontend UI/UX Design, Synchronized Student & Teacher Analytics Dashboards & Report Exports |

---

### Revision History

| Version | Date | Author(s) | Description of Change |
| :---: | :--- | :--- | :--- |
| 1.0 | 18 December 2026 | FocusLearn Team | Initial problem identification, stakeholder analysis, and baseline SRS draft. |
| 1.5 | 22 December 2026 | FocusLearn Team | Added WebRTC live classroom specifications, SQLite schema, and Gemini/Ollama integration. |
| 2.0 | 25 December 2026 | FocusLearn Team | Finalized 15-second smart liveness rule, read-only AI-driven Camera/Session Signal cards, pre-login horizontal onboarding flow, synchronized reports, and verification test matrix. |

---

### Table of Contents

1. [Introduction](#1-introduction)
2. [Requirements Specification](#2-requirements-specification)
3. [Analysis & Design Phase](#3-analysis--design-phase)
4. [User Interface (UI) & Screen Designs](#4-user-interface-ui--screen-designs)
5. [Implementation](#5-implementation)
6. [Testing](#6-testing)
7. [Deployment](#7-deployment)
8. [Future Enhancements](#8-future-enhancements)
9. [Conclusion](#9-conclusion)
10. [References](#10-references)

---

## 1. Introduction

### 1.1 Problem Identification

Contemporary digital and hybrid university classrooms face three persistent, measurable educational inefficiencies that directly degrade student learning outcomes and instructional effectiveness:

1. **Silent Confusion During Lectures:** In both live online sessions and self-paced recorded lectures, students frequently experience conceptual bottlenecks without raising questions due to hesitation, lecture pace, or asynchronous viewing. By the time instructors observe the gap in midterm or final assessments, multiple dependent topics have already been missed.
2. **Blind Live Online Classrooms:** Standard video-conferencing tools display raw video tiles without structured indicators of learner presence or material interaction. Instructors cannot reliably monitor in real time whether students remain present, are actively engaging with pushed lecture PDFs and recorded videos, or have submitted in-class comprehension tasks.
3. **Generic, One-Size-Fits-All Revision:** Post-lecture study materials—static slides, full transcripts, and uniform practice quizzes—do not adapt to each learner's moments of confusion, boredom, or weak topic mastery. Consequently, students allocate study time inefficiently instead of targeting the concepts where comprehension declined.

**Who is affected?** Undergraduate university students (reduced retention, disengaged revision, lower academic confidence) and faculty members (high manual overhead in tracking attendance/participation, delayed feedback on difficult topics).

**Severity & Need for a Software Solution:** Manual roll calls, post-hoc surveys, and fragmented third-party tools fail to deliver timely, objective, privacy-conscious signals during instruction. A unified software platform combining peer-to-peer live classrooms, local browser liveness checks, AI-powered personal engagement monitoring, adaptive study tools, and centralized analytics is required to close this feedback loop.

---

### 1.2 Purpose of Selecting This Project

The team selected **FocusLearn** for the CS25-A Software Engineering CLO-4 Project-Based Learning assignment due to its strong academic relevance, real-world applicability in higher education, and comprehensive coverage of modern Software Engineering disciplines:

- **Direct Campus Relevance:** University lectures increasingly blend in-person instruction, live online labs, and recorded revision. FocusLearn directly improves comprehension monitoring and classroom accountability for students and faculty.
- **Balanced Full-Stack & AI Scope:** The project exercises requirements engineering, REST API design, relational database modeling, peer-to-peer networking (WebRTC), edge computer vision (MediaPipe), backend affective computing (DeepFace), and large language model orchestration (Gemini 2.5 Flash with Ollama fallback).
- **Privacy-by-Design Motivation:** Unlike invasive proctoring systems that record and upload continuous student video, FocusLearn executes live classroom face-landmark estimation locally in the browser and transmits only aggregate telemetry and status values while keeping WebRTC video unrecorded and peer-to-peer.
- **Measurable Benefits:** Automated attendance flagging (subject to teacher review), instant lecture summaries, targeted MCQs, and topic-level faculty analytics reduce administrative burden and support timely academic intervention.

---

### 1.3 Project Description

**FocusLearn — AI-Powered Learning & Live Classroom Companion** is a full-stack web application built on a **React + Vite** frontend and a **Python Flask + SQLite** backend. It unifies four integrated pillars into a single role-protected platform:

1. **Live WebRTC Classrooms (Camera Signals Mode):** Instructors create classes identified by unique join codes, share uploaded MP4/WebM recordings and PDF notes, host peer-to-peer audio/video rooms for up to six participants, push live videos, PDFs, and questions, and monitor an 8-column real-time roster table alongside a read-only **CAMERA SIGNALS / Current activity** card (`Face in frame`, `Head movement signal`, `Eye-open estimate`) enforced by a **15-second static/no-face absence rule**.
2. **Personal Study Engagement Monitor (Session Signals Mode):** Students study via an interactive digital smart-board lecture with synchronized voice playback or load local video/audio lectures. Webcam frames are analyzed automatically by **DeepFace** on the backend to populate a strictly read-only **SESSION SIGNALS / Current engagement** card displaying `PRIMARY STATE`, `DOMINANT EMOTION`, and live percentage bars for **Concentrated**, **Engaged**, **Confused**, and **Bored**.
3. **Dual-Engine AI Study Companion:** Using lecture transcripts and engagement data, FocusLearn generates structured lecture summaries (with `.txt` download), targeted practice MCQs, and answers student questions via **Gemini 2.5 Flash**, automatically falling back to a local **Ollama (`gemma4:e2b`)** instance when Gemini is unavailable.
4. **Synchronized Student & Teacher Reports:** Every live classroom and personal study session synchronizes metrics into a central SQLite database. Students access interactive charts, section-by-section breakdown tables, live class attendance cards, and CSV/JSON exports. Faculty members view class-wide KPIs, difficult-topic bar charts, editable report records, and real-time notifications.

---

### 1.4 Project Scope

The following table establishes the explicit boundaries and initial-release limitations of FocusLearn v2.0.

| Category | In-Scope (Included in Release v2.0) | Out-of-Scope (Excluded from Release v2.0) |
| :--- | :--- | :--- |
| **Authentication & Roles** | Role-based registration/login for Students (unique roll number) and Teachers (`FOCUSLEARN_FACULTY_PASSCODE`), bearer token sessions, logout. | OAuth2/SSO integration with external university LDAP, password-reset email delivery, SMS two-factor authentication. |
| **Live Classrooms** | Class creation/join codes, rename/archive/restore, up to **6 WebRTC peers** per room (teacher included), direct unrecorded P2P video/audio, Google STUN discovery. | Rooms larger than 6 peers, server-side Selective Forwarding Unit (SFU), dedicated TURN relay server hosting, server-side cloud video recording. |
| **Materials & Tasks** | Uploading/viewing MP4/WebM recordings (up to 250 MB) and PDF notes (up to 25 MB), teacher deletion of mistaken videos, live PDF reader with scroll/read timing, live video push, live question tasks. | Automated grading of open-ended answers, DRM watermarking, collaborative whiteboard drawing, third-party LMS (Moodle/Canvas) plugins. |
| **Camera Liveness & Signals** | Local browser **MediaPipe Face Landmarker** processing, read-only **CAMERA SIGNALS** card, automatic **15-second** static/no-face `ABSENT` rule with movement recovery, teacher review flag. | Biometric identity verification / facial recognition, continuous video upload from live rooms, legal/disciplinary automated enforcement without teacher review. |
| **Personal Study AI** | Digital smart-board demo lecture, local media player, **DeepFace** webcam frame analysis (`POST /api/engagement/frame`), read-only 4-state engagement card (`Concentrated`, `Engaged`, `Confused`, `Bored`), audio recording and transcription. | Real-time classroom-wide DeepFace emotion inference across all WebRTC peers, clinical psychological diagnosis, mobile background recording. |
| **AI Study Tools** | **Gemini 2.5 Flash** lecture summaries, MCQs, study plan, and Q&A assistant with automatic **Ollama (`gemma4:e2b`)** fallback for Q&A and offline deterministic fallbacks for notes/quizzes. | Paid fine-tuned custom LLMs, multi-language real-time voice translation, plagiarism checking. |
| **Reporting & Export** | Synchronized SQLite persistence (`web_reports`), Student Report UI with bar chart, breakdown table, live class attendance card, CSV/JSON exports, Teacher analytics dashboard with report edit/delete. | Automated PDF transcript certification, institutional ERP gradebook push, multi-tenant university federation. |
| **Deployment & Clients** | Responsive dark/light themed web app (React + Vite), PWA manifest, LAN host auto-detection for mobile browsers, local Windows/Python execution. | Production app-store publishing (Google Play / Apple App Store builds) and multi-region Kubernetes orchestration. |

---

### 1.5 Target Users / Stakeholders

| Stakeholder Group | Description | Primary Interactions & Access Level | Authentication Requirement |
| :--- | :--- | :--- | :--- |
| **Students** | Enrolled university learners attending live classes and reviewing recorded/personal lectures. | Complete pre-login onboarding; join classes via class code; attend WebRTC rooms; view camera signals; read pushed PDFs and videos; submit task answers; run Personal Study Engagement Monitor; generate notes/MCQs; use AI Q&A; inspect and export Student Reports. | University email, password (min. 8 chars), and unique Roll Number (e.g., `F25605109`). |
| **Teachers / Faculty** | Course instructors managing live classes, instructional content, and class-wide performance analytics. | Create/rename/archive/restore classes; upload/manage MP4/WebM videos and PDFs; host live WebRTC sessions; toggle absence threshold mode; monitor read-only Camera Signals and 8-column roster table; push videos/PDFs/questions; review difficult-topic analytics; edit/delete student reports. | Faculty email, password (min. 8 chars), and server-configured `FOCUSLEARN_FACULTY_PASSCODE`. |
| **Course Supervisor / Evaluator** | NUTECH academic evaluator (**Mr. Naveed Yousuf**) reviewing SDLC compliance, SRS quality, and live demonstration. | Inspects public GitHub repository, verifies SRS deliverables, observes live Student/Teacher demonstration, and reviews test results. | GitHub collaborator access and demo credentials. |
| **System Administrator (Local Host Operator)** | Team lead or lab operator hosting the shared Flask API server and SQLite database. | Configures `.env` (`GEMINI_API_KEY`, `FOCUSLEARN_FACULTY_PASSCODE`), manages Ollama local service, backs up `data/focuslearn.sqlite3` and `data/classroom_uploads/`. | Local host OS access. |

---

## 2. Requirements Specification

### 2.1 Functional Requirements (FRs)

Each functional requirement is written in formal IEEE `"The system shall..."` syntax and prioritized using the MoSCoW scale (`High` = Must Have, `Medium` = Should Have, `Low` = Could Have).

| FR ID | Module | Requirement ("The system shall...") | Priority |
| :---: | :--- | :--- | :---: |
| **FR-01** | Onboarding & Auth | The system shall present a full-viewport, 5-slide horizontal onboarding interface (`Overview`, `Modes`, `What's New`, `Developed By`, `Login / Register`) with fixed top-left **Login** and **Register** navigation controls before authentication. | Medium |
| **FR-02** | Authentication | The system shall allow students to register using a full name, unique email address, password (minimum 8 characters), and unique roll number, and shall authenticate returning users using hashed password verification and expiring bearer tokens (12-hour TTL). | High |
| **FR-03** | Faculty Security | The system shall restrict teacher/faculty account registration to requests supplying a valid server-side passcode defined by `FOCUSLEARN_FACULTY_PASSCODE` and shall enforce role-based access control (HTTP 403) across all student and teacher endpoints. | High |
| **FR-04** | Classroom Management | The system shall allow authenticated teachers to create classrooms with unique generated join codes, rename classes, and archive or restore classes while preserving all uploaded materials and historical attendance records; archived classes shall be hidden from students. | High |
| **FR-05** | Resource Management | The system shall allow teachers to upload MP4/WebM video recordings (up to 250 MB) and PDF notes (up to 25 MB) into `data/classroom_uploads/`, generate time-limited signed access links for authorized members, and permanently delete mistakenly uploaded videos upon confirmation. | High |
| **FR-06** | Live WebRTC Rooms | The system shall establish direct peer-to-peer WebRTC audio/video sessions supporting up to 6 concurrent participants (teacher included) via polling-based SDP offer/answer and ICE signaling endpoints without recording live peer media on the server. | High |
| **FR-07** | Live Camera Signals | The system shall execute MediaPipe Face Landmarker inference locally in each student's browser during a live class and display a strictly read-only **CAMERA SIGNALS / Current activity** card in both Student and Teacher views showing `Face in frame`, `Head movement signal`, and `Eye-open estimate`. | High |
| **FR-08** | 15s Liveness Rule | The system shall continuously track face presence and landmark movement during live classes; if no face or static/zero head movement persists continuously for 15 seconds, the system shall automatically set `attendance_status` to `ABSENT`, and upon resumed natural movement shall reset the timer and restore `PRESENT / ACTIVE`. | High |
| **FR-09** | Teacher Live Roster | The system shall render an 8-column real-time teacher monitoring table (`Student`, `Live status`, `Active / absent`, `PDF read`, `Tasks`, `Video watched`, `Student check-in`, `Participation`) updated automatically from backend attendance, reading, video progress, and submission telemetry. | High |
| **FR-10** | In-Class Tasks | The system shall allow teachers to push live uploaded videos, PDF notes, and live questions to joined students, and shall track focused-tab video watch progress, PDF scroll/reading duration, and student answer submissions toward an estimated participation score. | High |
| **FR-11** | Engagement Monitor | The system shall provide a standalone Personal Study **Engagement Monitor** with a spoken-voice digital smart-board lecture, local video/audio file loading, microphone recording, and a strictly read-only **SESSION SIGNALS / Current engagement** card displaying `PRIMARY STATE`, `DOMINANT EMOTION`, and 4 live bars (`Concentrated`, `Engaged`, `Confused`, `Bored`). | High |
| **FR-12** | AI Frame Analysis | The system shall expose `POST /api/engagement/frame` to decode uploaded webcam JPEG frames via OpenCV, run thread-safe **DeepFace** emotion analysis, compute clamped 0–100 plain-float scores for `concentrated`, `engaged`, `confused`, and `bored`, track session emotion counts, and return the result in real time without manual user override controls. | High |
| **FR-13** | AI Study Companion | The system shall generate structured lecture summaries (with `.txt` download) and targeted practice MCQs from session transcripts/engagement data via **Gemini 2.5 Flash**, and shall answer student questions with automatic fallback to local **Ollama (`gemma4:e2b`)** when Gemini is unavailable. | Medium |
| **FR-14** | Student Report Sync | The system shall idempotently synchronize live class attendance and camera activity (`POST /api/classrooms/<id>/sync-report`) and personal study 4-state engagement summaries (`POST /api/student/reports`) into SQLite, displaying summary tiles, distribution bar chart, breakdown table, and **Export CSV** / **Export JSON** actions in the Student Report. | High |
| **FR-15** | Teacher Analytics | The system shall provide a Faculty Dashboard displaying class KPIs (`Students attended`, `Lecture reports`, `Average focus`, `Average quiz score`), a difficult-topics bar chart with actionable guidance, new-report notifications, and report edit/delete controls. | High |

---

### 2.2 Non-Functional Requirements (NFRs)

| NFR ID | Category | Quality Attribute Requirement | Target / Verification Metric |
| :---: | :--- | :--- | :--- |
| **NFR-01** | **Performance** | The system shall return standard REST API responses (auth, classroom status, telemetry, report sync) promptly and process individual DeepFace webcam frames within the client request timeout window without blocking the React UI thread. | Standard API latency <= 500 ms on LAN; `POST /api/engagement/frame` timeout budget 15 s (typical warm inference < 1.5 s); MediaPipe landmark loop throttled to >= 400 ms per frame. |
| **NFR-02** | **Security** | The system shall protect passwords using salted cryptographic hashing (`werkzeug.security.generate_password_hash`), authenticate sessions with SHA-256-hashed opaque bearer tokens, validate faculty signup against `FOCUSLEARN_FACULTY_PASSCODE`, sign resource URLs with `URLSafeTimedSerializer`, and parameterize all SQL queries. | Zero plaintext password or raw token storage; HTTP 401/403 enforced on unauthorized routes; archived class links rejected for students. |
| **NFR-03** | **Privacy** | The system shall perform live classroom face-landmark inference solely within the client browser, transmit only aggregate numeric metrics and status labels to the server, and prohibit server-side recording of peer-to-peer WebRTC streams. | Zero raw landmark arrays or live classroom video frames stored in SQLite or `data/classroom_uploads/`. |
| **NFR-04** | **Usability** | The system shall provide a responsive dark/light multi-theme interface with clear visual hierarchy, read-only AI indicators (no confusing manual override sliders/dropdowns), horizontal pre-login onboarding requiring no vertical scrolling on desktop, and accessible ARIA progressbars/labels. | Clean layout on 1280x720 desktop, tablet, and mobile viewports; keyboard navigation (`ArrowLeft`/`ArrowRight`) supported on onboarding slides. |
| **NFR-05** | **Reliability** | The system shall gracefully handle external AI outages, malformed/partial JSON writes, and concurrent frame-analysis threads. Ask Questions shall fail over from Gemini 2.5 Flash to local Ollama (`gemma4:e2b`); summaries and MCQs shall provide deterministic offline fallbacks; session export shall cast NumPy `float32` scalars to Python `float` inside a per-session `threading.Lock()`. | Zero HTTP 500 crashes caused by `float32` JSON serialization or concurrent deque mutation; idempotent upsert prevents HTTP 409 failures during live class report sync. |
| **NFR-06** | **Maintainability** | The codebase shall separate presentation (`frontend/src/components/`), API client logic (`frontend/src/services/api.js`), backend routes (`api_server.py`), CV engine (`engagement_monitor.py`), AI utilities (`modules/utils.py`), and automated tests (`tests/test_classrooms.py`), with idempotent SQLite schema migrations (`ALTER TABLE`) on startup. | Clean Vite production build (`npm run build`), zero Python syntax errors (`py_compile`), backward-compatible DB column migrations. |
| **NFR-07** | **Scalability** | The architecture shall offload live classroom audio/video bandwidth from the Flask server via peer-to-peer WebRTC and support multiple simultaneous classrooms persisted in indexed SQLite tables. | Up to 6 full-mesh WebRTC peers per room; SQLite WAL/timeout handling (10 s) for concurrent requests; stateless file links served with conditional HTTP range support for videos. |
| **NFR-08** | **Compatibility** | The frontend shall operate on modern Chromium/Edge/Safari/Firefox browsers across Windows, macOS, Android, and iOS, provide PWA installability, include Capacitor configuration, and dynamically resolve the backend API host from `window.location.hostname` for seamless LAN mobile testing. | Compatible with ES2020+ browsers; HTTPS (or localhost / secure-origin flag) documented for `navigator.mediaDevices.getUserMedia`. |

---

## 3. Analysis & Design Phase

### 3.1 System Design Overview

FocusLearn employs a **hybrid Client-Server + Peer-to-Peer (WebRTC) Architecture** designed to balance centralized data integrity with low-latency multimedia and privacy-preserving edge AI:

1. **Presentation Layer (React 18 + Vite SPA / PWA):** Renders role-isolated workspaces (`WebAuthGate` onboarding, `ActionButtons` student hub, `ClassroomWorkspace` live room, `EngagementMonitor` personal study view, `TeacherDashboard` faculty analytics). Executes **MediaPipe Face Landmarker** locally in WebAssembly/WebGL for live classroom liveness detection without uploading raw classroom video frames.
2. **Peer-to-Peer Media Layer (WebRTC):** Establishes full-mesh direct browser-to-browser audio and video connections (maximum 6 participants per room) using Google's public STUN server (`stun:stun.l.google.com:19302`) for NAT traversal. The Flask API acts strictly as a lightweight SDP/ICE signaling relay.
3. **Application & AI Layer (Python Flask REST API):** Enforces token authentication, role permissions, classroom lifecycle, signed file delivery, attendance state evaluation, audio transcription (`speech_recognition` + `pydub`), thread-safe **DeepFace** emotion analysis (`engagement_monitor.py`), and dual-engine AI generation (**Gemini 2.5 Flash** with **Ollama `gemma4:e2b`** and offline fallbacks).
4. **Persistence Layer (SQLite + Local Filesystem):** Stores all relational entities in `data/focuslearn.sqlite3` with foreign keys and startup migrations, while storing uploaded classroom MP4/WebM/PDF files under `data/classroom_uploads/` and personal study artifacts (audio, transcripts, engagement JSON) under `data/`.

---

### 3.2 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Client Layer (React 18 + Vite PWA)"]
        direction LR
        ST["Student Browser\n(WebAuthGate, Classroom, Monitor, Report)"]
        TC["Teacher Browser\n(TeacherDashboard, Live Roster, Materials)"]
        MP["MediaPipe Face Landmarker\n(Local WASM/GPU — No Raw Landmarks Sent)"]
        ST --- MP
    end

    subgraph P2P["Peer-to-Peer Media Plane"]
        STUN["Google Public STUN Server\n(stun.l.google.com:19302)"]
        WEBRTC["Direct WebRTC Audio/Video Mesh\n(Max 6 Peers — Unrecorded)"]
        ST <-->|"P2P Media"| WEBRTC
        TC <-->|"P2P Media"| WEBRTC
        WEBRTC -.->|"NAT Discovery"| STUN
    end

    subgraph Backend["Backend Layer (Python Flask API :8000)"]
        AUTH["Auth & RBAC Middleware\n(Bearer Tokens + Faculty Passcode)"]
        CLASSAPI["Classroom, Signaling & Attendance API\n(15s Liveness Rule + Sync Report)"]
        ENGAPI["Engagement & Study API\n(DeepFace + Thread Lock + Audio)"]
        AIORCH["AI Orchestrator\n(Gemini 2.5 Flash -> Ollama / Offline)"]
    end

    subgraph ExternalAI["AI & Speech Services"]
        GEMINI["Google Gemini API\n(gemini-2.5-flash)"]
        OLLAMA["Local Ollama Server\n(gemma4:e2b Fallback)"]
        SR["SpeechRecognition / pydub\n(Audio Transcription)"]
    end

    subgraph Storage["Persistence Layer"]
        DB[("SQLite Database\ndata/focuslearn.sqlite3")]
        UPLOADS[("Classroom Uploads\ndata/classroom_uploads/")]
        DATA[("Session Artifacts\ndata/audio, transcripts, engagement")]
    end

    ST -->|"HTTPS/HTTP REST + JPEG Frames"| AUTH
    TC -->|"HTTPS/HTTP REST"| AUTH
    AUTH --> CLASSAPI
    AUTH --> ENGAPI
    ENGAPI --> AIORCH
    AIORCH -->|"Primary"| GEMINI
    AIORCH -->|"Fallback"| OLLAMA
    ENGAPI --> SR
    CLASSAPI --> DB
    CLASSAPI --> UPLOADS
    ENGAPI --> DB
    ENGAPI --> DATA
```

*Figure 3.1: FocusLearn Hybrid Client-Server, WebRTC Peer-to-Peer, and Dual-Engine AI System Architecture.*

---

### 3.3 Database Design

FocusLearn persists data in SQLite (`data/focuslearn.sqlite3`). The core logical schema links **Users**, **Classrooms**, **Materials**, **AttendanceLogs**, and **EngagementReports**, supplemented by supporting tables for bearer tokens, memberships, WebRTC signaling, live tasks, reading progress, and video progress.

```mermaid
erDiagram
    WEB_USERS ||--o{ WEB_TOKENS : authenticates
    WEB_USERS ||--o{ WEB_CLASSROOMS : teaches
    WEB_USERS ||--o{ WEB_CLASSROOM_MEMBERS : joins
    WEB_CLASSROOMS ||--o{ WEB_CLASSROOM_MEMBERS : contains
    WEB_CLASSROOMS ||--o{ WEB_CLASSROOM_RESOURCES : hosts
    WEB_CLASSROOMS ||--o{ WEB_CLASSROOM_RUNS : runs
    WEB_CLASSROOM_RUNS ||--o{ WEB_CLASSROOM_ATTENDANCE : records
    WEB_USERS ||--o{ WEB_CLASSROOM_ATTENDANCE : logs
    WEB_CLASSROOM_RUNS ||--o{ WEB_CLASSROOM_TASKS : includes
    WEB_CLASSROOM_TASKS ||--o{ WEB_CLASSROOM_TASK_SUBMISSIONS : receives
    WEB_CLASSROOM_TASKS ||--o{ WEB_CLASSROOM_READING_PROGRESS : tracks
    WEB_CLASSROOM_RUNS ||--o{ WEB_CLASSROOM_VIDEO_PROGRESS : measures
    WEB_USERS ||--o{ WEB_REPORTS : owns

    WEB_USERS {
        TEXT id PK
        TEXT full_name
        TEXT email UK
        TEXT role "student | teacher"
        TEXT roll_number UK
        TEXT password_hash
        TEXT created_at
    }

    WEB_CLASSROOMS {
        TEXT id PK
        TEXT teacher_id FK
        TEXT title
        TEXT code UK
        INTEGER is_live
        TEXT created_at
        TEXT live_started_at
    }

    WEB_CLASSROOM_RESOURCES {
        TEXT id PK
        TEXT classroom_id FK
        TEXT uploaded_by FK
        TEXT title
        TEXT original_name
        TEXT stored_name UK
        TEXT resource_type "video | pdf"
        TEXT mime_type
        INTEGER size_bytes
        TEXT created_at
    }

    WEB_CLASSROOM_ATTENDANCE {
        TEXT run_id PK_FK
        TEXT classroom_id FK
        TEXT user_id PK_FK
        INTEGER camera_on
        TEXT live_status "active | away | sleeping | spoof | camera_off | unverified"
        TEXT attendance_status "PRESENT | ABSENT"
        INTEGER face_present
        INTEGER absence_seconds
        INTEGER active_seconds
        REAL eyes_closed_seconds
        INTEGER blink_count
        REAL movement_score
        TEXT status_detail
        TEXT last_update_at
        TEXT updated_at
    }

    WEB_REPORTS {
        TEXT id PK
        TEXT session_id UK
        TEXT user_id FK
        REAL focus_pct
        INTEGER confused_moments
        REAL quiz_score
        REAL concentrated_pct
        REAL engaged_pct
        REAL confused_pct
        REAL bored_pct
        TEXT primary_state
        TEXT dominant_emotion
        TEXT engagement_summary_json
        TEXT weak_topics_json
        TEXT flagged_timestamps_json
        TEXT notes
        TEXT transcript
        TEXT created_at
    }
```

*Figure 3.2: Entity-Relationship (ER) Diagram of the FocusLearn SQLite Database Schema.*

#### Core SQLite Table Definitions

| Logical Entity | Physical SQLite Table | Primary Key | Foreign Keys | Key Constraints & Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Users** | `web_users` | `id` | — | `email` UNIQUE (NOCASE), `roll_number` UNIQUE (NOCASE), `role IN ('student', 'teacher')`. Stores identity and salted password hashes. |
| **Auth Tokens** | `web_tokens` | `token_hash` | `user_id -> web_users(id)` | Stores SHA-256 hashes of active bearer tokens with `expires_at` (12-hour TTL). |
| **Classrooms** | `web_classrooms` | `id` | `teacher_id -> web_users(id)` | `code` UNIQUE (NOCASE). Tracks live status (`is_live`) and live start timestamp. Paired with `web_classroom_archives` and `web_classroom_settings`. |
| **Materials** | `web_classroom_resources` | `id` | `classroom_id -> web_classrooms(id)`, `uploaded_by -> web_users(id)` | `stored_name` UNIQUE, `resource_type IN ('video', 'pdf')`. Links metadata to disk files under `data/classroom_uploads/`. |
| **AttendanceLogs** | `web_classroom_attendance` | `(run_id, user_id)` | `run_id -> web_classroom_runs(id)`, `classroom_id`, `user_id` | `attendance_status IN ('PRESENT', 'ABSENT')`. Tracks live status, active/absent timers, blink count, eye closure, and movement score per session run. |
| **Tasks & Progress** | `web_classroom_tasks`, `*_submissions`, `*_reading_progress`, `*_video_progress` | `id` / composite | `run_id`, `task_id`, `resource_id`, `user_id` | Tracks pushed PDFs/questions, student answers, focused-tab PDF reading seconds/scroll state, and live video watch duration. |
| **EngagementReports** | `web_reports` | `id` | `user_id -> web_users(id)` | `session_id` UNIQUE. Persists synchronized 4-state scores (`concentrated_pct`, `engaged_pct`, `confused_pct`, `bored_pct`), `primary_state`, `dominant_emotion`, `engagement_summary_json` (including `liveClassActivity`), quiz score, weak topics, flagged timestamps, notes, and transcript. |

---

### 3.4 UML Diagrams

#### 3.4.1 Use Case Diagram

```mermaid
flowchart LR
    STU(["Student Actor"])
    TCH(["Teacher / Faculty Actor"])
    AIE(["AI Engine\n(MediaPipe / DeepFace / Gemini / Ollama)"])

    subgraph SYS["FocusLearn System Boundary"]
        UC1["UC-01: Register & Sign In (RBAC)"]
        UC2["UC-02: Create / Archive / Manage Classroom"]
        UC3["UC-03: Join Classroom via Class Code"]
        UC4["UC-04: Attend Live WebRTC Class (Max 6 Peers)"]
        UC5["UC-05: Upload & Share Video / PDF Materials"]
        UC6["UC-06: Monitor 15s Camera Liveness & Roster Table"]
        UC7["UC-07: Push Video, PDF & Live Questions"]
        UC8["UC-08: Run Personal Engagement Monitor"]
        UC9["UC-09: Generate AI Summary, MCQs & Q&A"]
        UC10["UC-10: View & Export Synchronized Student Report"]
        UC11["UC-11: Review, Edit & Delete Teacher Analytics"]
    end

    STU --> UC1
    STU --> UC3
    STU --> UC4
    STU --> UC8
    STU --> UC9
    STU --> UC10

    TCH --> UC1
    TCH --> UC2
    TCH --> UC4
    TCH --> UC5
    TCH --> UC6
    TCH --> UC7
    TCH --> UC11

    UC4 --- AIE
    UC6 --- AIE
    UC8 --- AIE
    UC9 --- AIE
```

*Figure 3.3: FocusLearn Use Case Diagram Depicting Student, Teacher, and AI Engine Actors.*

---

#### 3.4.2 Use Case Descriptions

| Field | UC-01: Register & Authenticate Account |
| :--- | :--- |
| **Actors** | Student, Teacher / Faculty |
| **Preconditions** | User opens FocusLearn and navigates to Slide 5 (`Login / Register`) or clicks top-left **Login** / **Register**. |
| **Main Flow** | 1. User selects `Sign in` or `Register`. 2. For registration, user picks role (`student` or `teacher`), enters full name, email, password (>= 8 chars), and either Roll Number (student) or `FOCUSLEARN_FACULTY_PASSCODE` (teacher). 3. Flask validates uniqueness/passcode, hashes password, creates user and 12-hour bearer token. 4. Frontend stores token in `localStorage` and routes to Student hub or Teacher Dashboard. |
| **Alternative / Exception Flows** | Duplicate email/roll number returns HTTP 409; invalid faculty passcode returns HTTP 403; wrong credentials return HTTP 401 with inline error alert. |
| **Postconditions** | Authenticated user session active with role-guarded API access. |

| Field | UC-06: Monitor Live Camera Liveness (15-Second Rule) |
| :--- | :--- |
| **Actors** | Student, Teacher, AI Engine (MediaPipe) |
| **Preconditions** | Teacher started live classroom; student enabled camera and joined WebRTC room. |
| **Main Flow** | 1. Browser loads MediaPipe Face Landmarker locally. 2. Every ~400 ms, face presence, nose movement delta, and eye aspect ratio (EAR) are evaluated. 3. Read-only **CAMERA SIGNALS** card updates live for Student and aggregates for Teacher. 4. Telemetry posts to `POST /api/classrooms/<id>/telemetry` and syncs to `POST /api/classrooms/<id>/sync-report`. 5. If no face or zero/static movement persists for 15 continuous seconds, `attendance_status` changes to `ABSENT` and updates the teacher's 8-column roster table. 6. When natural movement resumes, timer resets and status returns to `PRESENT / ACTIVE`. |
| **Alternative / Exception Flows** | Camera turned off sets `live_status = camera_off`; MediaPipe load failure sets `unverified` without false-absent penalization. |
| **Postconditions** | Attendance state, active/absent timers, and camera activity percentages persist in SQLite. |

| Field | UC-08: Run Personal Study Engagement Monitor |
| :--- | :--- |
| **Actors** | Student, AI Engine (DeepFace) |
| **Preconditions** | Student authenticated and opened **Engagement Monitor** from dashboard. |
| **Main Flow** | 1. Student starts monitoring and grants camera/microphone access. 2. Frontend calls `POST /api/engagement/start`, initializes audio `MediaRecorder`, and plays smart-board demo or local lecture. 3. Every 1.5 s, off-screen `<video>` captures a JPEG frame and sends it to `POST /api/engagement/frame`. 4. Backend decodes frame via OpenCV, runs thread-locked DeepFace analysis, clamps scores to plain Python `float`, and returns `scores`, `primaryState`, and `dominantEmotion`. 5. Read-only **SESSION SIGNALS** card updates live. 6. On **End session**, `POST /api/engagement/stop` safely exports JSON, transcribes audio, and saves synchronized report via `POST /api/student/reports`. |
| **Alternative / Exception Flows** | If a single frame request fails or times out (> 15 s), latest AI reading stays visible and a single console warning is logged. Duplicate report saves (HTTP 409) are handled gracefully. |
| **Postconditions** | Engagement timeline, transcript, and 4-state averages saved and displayed in Student Report. |

| Field | UC-09: Generate AI Lecture Summary, MCQs & Q&A |
| :--- | :--- |
| **Actors** | Student, AI Engine (Gemini 2.5 Flash / Ollama) |
| **Preconditions** | Completed lecture session exists (`currentSessionId`) with transcript segments. |
| **Main Flow** | 1. Student opens **Lecture Summary**, **MCQ Quiz**, or **Ask Questions**. 2. Backend prompts `gemini-2.5-flash` with transcript/engagement context. 3. Structured JSON notes/MCQs or conversational answers return to UI. 4. Notes and quiz scores PATCH into `web_reports`. |
| **Alternative / Exception Flows** | If Gemini API quota/network fails during Q&A, backend transparently routes request to local **Ollama (`gemma4:e2b`)**. For summaries/MCQs, deterministic offline transcript builders generate usable study content with a clear notice. |
| **Postconditions** | Updated quiz score, weak topics, and study notes persisted in SQLite for Teacher Dashboard review. |

| Field | UC-11: Review, Edit & Delete Student Reports (Teacher) |
| :--- | :--- |
| **Actors** | Teacher / Faculty |
| **Preconditions** | Teacher authenticated and at least one student report exists in `web_reports`. |
| **Main Flow** | 1. Teacher views KPI summary cards and difficult-topic chart (`GET /api/teacher/analytics`). 2. Teacher clicks a student row to inspect timestamps, weak topics, notes, and transcript. 3. Teacher edits scores/notes or permanently deletes a selected report (`PATCH` / `DELETE /api/teacher/reports/<id>`). |
| **Alternative / Exception Flows** | Non-teacher requests receive HTTP 403; out-of-range scores (< 0 or > 100) return HTTP 400. |
| **Postconditions** | Class-wide analytics recalculate immediately upon refresh. |

---

#### 3.4.3 Class Diagram

```mermaid
classDiagram
    class User {
        +String id
        +String fullName
        +String email
        +String role
        +String rollNumber
        -String passwordHash
        +register()
        +login()
        +logout()
    }

    class Classroom {
        +String id
        +String teacherId
        +String title
        +String code
        +Boolean isLive
        +Boolean demoMode
        +create()
        +rename(title)
        +archive(flag)
        +startLive()
        +endLive()
    }

    class ClassroomResource {
        +String id
        +String classroomId
        +String title
        +String resourceType
        +String mimeType
        +Integer sizeBytes
        +upload()
        +issueSignedLink()
        +deleteVideo()
    }

    class FaceLivenessMonitor {
        +Number STATIC_ABSENCE_SECONDS = 15
        +Number MOVEMENT_DELTA_THRESHOLD
        +Number blinkCount
        +Number movementScore
        +Number staticSeconds
        +processFrame(now)
        +evaluateEyeAspectRatio(landmarks)
        +publishMetrics()
    }

    class AttendanceRecord {
        +String runId
        +String userId
        +Boolean cameraOn
        +Boolean facePresent
        +String liveStatus
        +String attendanceStatus
        +Integer activeSeconds
        +Integer absenceSeconds
        +Number movementScore
        +Number eyesClosedSeconds
        +updateFromTelemetry(data)
        +calculateParticipation()
    }

    class EngagementMonitor {
        +Deque emotionHistory
        +Dict engagementScoresHistory
        +String engagementState
        +String dominantEmotion
        +Dict currentScores
        +analyzeFrame(frame)
        +calculateAllEngagementScores(emotions)
        +getSmoothedState()
        +exportData(outputDir, audioPath)
    }

    class StudentReport {
        +String id
        +String sessionId
        +String userId
        +Number concentratedPct
        +Number engagedPct
        +Number confusedPct
        +Number boredPct
        +String primaryState
        +String dominantEmotion
        +Number quizScore
        +Dict liveClassActivity
        +syncLiveClass()
        +exportCsv()
        +exportJson()
    }

    class AIStudyAssistant {
        +String geminiModel = "gemini-2.5-flash"
        +String ollamaModel = "gemma4:e2b"
        +generateSummary(transcript)
        +generateMcqs(engagement, transcript)
        +answerQuestion(prompt)
        +buildOfflineFallback()
    }

    User "1" --> "*" Classroom : manages
    Classroom "1" *-- "*" ClassroomResource : contains
    Classroom "1" *-- "*" AttendanceRecord : tracks
    User "1" --> "*" AttendanceRecord : produces
    FaceLivenessMonitor ..> AttendanceRecord : emits telemetry
    EngagementMonitor ..> StudentReport : feeds 4-state averages
    AttendanceRecord ..> StudentReport : syncs attendance
    User "1" --> "*" StudentReport : owns
    AIStudyAssistant ..> StudentReport : enriches notes & quiz
```

*Figure 3.4: UML Class Diagram of Core Domain Entities, AI Pipelines, and Services.*

---

#### 3.4.4 Activity Diagrams

**A. Live Classroom 15-Second Smart Liveness Check**

```mermaid
flowchart TD
    Start(["Start Live Class Monitoring"]) --> CheckCam{"Camera track\nenabled & live?"}
    CheckCam -- No --> CamOff["Set live_status = camera_off\nFace in frame = 0%\nEmit telemetry"]
    CheckCam -- Yes --> LoadMP["Run MediaPipe FaceLandmarker\n(every >= 400 ms)"]
    LoadMP --> FaceFound{"Face landmarks\ndetected?"}
    FaceFound -- No --> IncNoFace["Increment noFaceSince timer\nface_in_frame = 0%, movement = 0%"]
    IncNoFace --> Check15A{"noFaceSeconds >= 15?"}
    Check15A -- Yes --> MarkAbsA["Set attendance_status = ABSENT\nstatus_detail = No face for 15s"]
    Check15A -- No --> KeepAway["Set live_status = away\nShow countdown timer"]
    FaceFound -- Yes --> ResetNoFace["Reset noFaceSince = 0\nCompute EAR & Nose delta"]
    ResetNoFace --> Moved{"Head delta >= threshold\nOR blink detected?"}
    Moved -- Yes --> ResetStatic["Reset lastMovementAt = now\nstaticSeconds = 0"]
    ResetStatic --> MarkPres["Set attendance_status = PRESENT\nlive_status = active (or sleeping if EAR low >= 5s)"]
    Moved -- No --> IncStatic["staticSeconds = now - lastMovementAt"]
    IncStatic --> Check15B{"staticSeconds >= 15?"}
    Check15B -- Yes --> MarkAbsB["Set live_status = spoof\nattendance_status = ABSENT"]
    Check15B -- No --> KeepCurr["Maintain PRESENT; update timer"]
    CamOff --> Sync["Update Read-Only CAMERA SIGNALS Card\nPOST /telemetry & /sync-report"]
    MarkAbsA --> Sync
    KeepAway --> Sync
    MarkPres --> Sync
    MarkAbsB --> Sync
    KeepCurr --> Sync
    Sync --> EndLoop(["Next Animation Frame"])
```

*Figure 3.5: Activity Diagram for Browser-Side 15-Second Static Face and No-Face Liveness Detection.*

**B. Personal Study DeepFace Frame Analysis & Session Stop**

```mermaid
flowchart TD
    S0(["Student Clicks Start Monitoring"]) --> S1["Request Camera + Mic Access\nPOST /api/engagement/start"]
    S1 --> S2["Capture Off-Screen Video Frame\n(320px JPEG every 1.5 s)"]
    S2 --> S3["POST /api/engagement/frame\n(timeout 15 s)"]
    S3 --> S4["Acquire Per-Session threading.Lock\nDecode via OpenCV"]
    S4 --> S5["DeepFace.analyze(actions=['emotion'])\nCast numpy.float32 -> Python float"]
    S5 --> S6["Compute Clamped 0-100 Scores:\nConcentrated, Engaged, Confused, Bored"]
    S6 --> S7["Update Primary State, Dominant Emotion\n& Read-Only SESSION SIGNALS Card"]
    S7 --> S8{"Session ended?"}
    S8 -- No --> S2
    S8 -- Yes --> S9["Stop Tracks & Upload Audio Blob\nPOST /api/engagement/stop"]
    S9 --> S10["Export Safe JSON (Locked)\nTranscribe Audio -> Segment JSON"]
    S10 --> S11["POST /api/student/reports\nPersist 4-State Summary & Sync UI"]
    S11 --> S12(["End: Report Ready for Export & Faculty View"])
```

*Figure 3.6: Activity Diagram for Thread-Safe DeepFace Frame Analysis and Synchronized Session Export.*

---

#### 3.4.5 State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> Unjoined
    Unjoined --> Joined : Join with valid Class Code & enable camera
    Joined --> Present_Active : MediaPipe detects face + natural movement
    Joined --> Camera_Off : User disables camera track
    Joined --> Unverified : MediaPipe model unavailable

    state Present_Active {
        [*] --> Moving
        Moving --> Drowsy_Alert : Eyes closed or head lowered >= 5s
        Drowsy_Alert --> Moving : Eyes open / posture restored
    }

    Present_Active --> Absent : No face OR static movement >= 15s
    Absent --> Present_Active : Natural face/head movement resumes (timer reset)
    Present_Active --> Camera_Off : Camera turned off
    Camera_Off --> Absent : Camera off >= 15s / threshold
    Camera_Off --> Present_Active : Camera turned on + movement detected
    Absent --> Session_Ended : Leave / End live class
    Present_Active --> Session_Ended : Leave / End live class
    Session_Ended --> [*] : Final attendance synced to web_reports
```

*Figure 3.7: UML State Machine Diagram of Student Live Classroom Attendance Lifecycle.*

---

## 4. User Interface (UI) & Screen Designs

### 4.1 UI Overview

FocusLearn delivers a modern, dark-first interface (`#090d16` background with `#0f172a` slate cards and cyan `#67e8f9` / violet `#a78bfa` / emerald `#34d399` / amber `#fbbf24` accents) complemented by user-selectable **Light and Dark theme palettes** post-login. Key interaction design principles include:

- **Zero-Scroll Pre-Login Entry:** The onboarding deck occupies exactly `100vh` (`100dvh`) with smooth horizontal `translate3d` slide transitions and persistent top-left **Login** / **Register** buttons.
- **Strictly Read-Only AI Signal Cards:** Both **CAMERA SIGNALS / Current activity** (live classrooms) and **SESSION SIGNALS / Current engagement** (personal study) contain zero dropdowns, sliders, or manual override buttons, preserving data integrity.
- **Consistent Visual Feedback:** Live pulsing status pills, ARIA-labeled progress bars, clear warning banners for 15-second absence alerts, and tabular numerals (`font-variant-numeric: tabular-nums`) keep real-time counters legible without layout jitter.

---

### 4.2 Wireframes / Sketches (Before Implementation)

#### Wireframe 4.1 — Pre-Login Horizontal Onboarding Deck
```text
+------------------------------------------------------------------------------+
| [Login] [Register]   (1.Overview)(2.Modes)(3.New)(4.Team)(5.Auth)  [F] Brand |
+------------------------------------------------------------------------------+
|                                                                              |
|  [BADGE: AI-POWERED LEARNING PLATFORM]     +------------------------------+  |
|  FocusLearn — AI-Powered Learning          | [o o o] Live Preview  [LIVE] |  |
|  & Live Classroom Companion                | +------------+-------------+ |  |
|                                            | | PRIMARY    | LIVENESS    | |  |
|  Brief description of WebRTC, MediaPipe,   | |Concentrated|Face Detected| |  |
|  DeepFace, Gemini/Ollama & Synced Reports. | +------------+-------------+ |  |
|                                            | Concentrated [========] 78%  |  |
|  [WebRTC] [15s Rule] [DeepFace] [AI Tutor] | Engaged      [======  ] 64%  |  |
|                                            | Confused     [==      ] 18%  |  |
|  [ Next -> ]   Skip to Login               | Bored        [=       ]  9%  |  |
|                                            +------------------------------+  |
+------------------------------------------------------------------------------+
|                           (====)  (o)  (o)  (o)  (o)                         |
+------------------------------------------------------------------------------+
```
*Description:* Persistent fixed navbar with top-left authentication shortcuts, center step tabs, right brand identity, two-column hero with dashboard preview card, horizontal slide transition track, and bottom step dots.

#### Wireframe 4.2 — Live Classroom View (Camera Signals + 8-Column Roster Table)
```text
+------------------------------------------------------------------------------+
| [LIVE] Software Engineering   2/6 connected    [ ] Demo 30s  [End/Leave]     |
+------------------------------------------------------------------------------+
| +-----------------------+ +-----------------------+                          |
| | Local Camera Tile     | | Remote Peer Tile      |  [Mute] [Turn Cam Off]   |
| +-----------------------+ +-----------------------+                          |
| +--------------------------------------------------------------------------+ |
| | (o) CAMERA SIGNALS / Current activity                       [* Automatic]| |
| | +-----------------------------------+ +--------------------------------+ | |
| | | LIVE CAMERA STATUS: Face Detected | | FACE IN FRAME: Detected        | | |
| | +-----------------------------------+ +--------------------------------+ | |
| | Face in frame          [======================================]  100%    | |
| | Head movement signal   [==========================            ]   68%    | |
| | Eye-open estimate      [====================================  ]   95%    | |
| | Note: Local face landmarks estimate presence and movement only...        | |
| +--------------------------------------------------------------------------+ |
| +--------------------------------------------------------------------------+ |
| | Student | Live status | Active/absent | PDF | Tasks | Video | Check-in|% | |
| | Ali     | Active      | 03:12 / 00:00 | 1/1 | 1/1   | Watch | Focused |92| |
| +--------------------------------------------------------------------------+ |
| [ In-class reading & tasks: Push Video | Push PDF | Ask Live Question ]      |
+------------------------------------------------------------------------------+
```
*Description:* Displays live WebRTC video grid, read-only AI-driven **CAMERA SIGNALS** card for both Student and Teacher, the untouched 8-column Teacher Live Monitoring Table, and in-class PDF/video/question controls.

#### Wireframe 4.3 — Engagement Monitor & Synchronized Student Report
```text
+------------------------------------------------------------------------------+
| SESSION MONITOR                                [Theme] [Monitoring live 01:14]|
+-----------------------------------------------+------------------------------+
| INTERACTIVE LECTURE (Smart-Board / Local)     | CAMERA PREVIEW  [REC 01:14]  |
|   Chapter 1: Intro to ML   Key Formula        +------------------------------+
|   [ > Play Voice ] [====o======] 00:12/00:48  | SESSION SIGNALS  [*Sim Prev] |
|                                               | [PRIMARY STATE][DOM EMOTION] |
| LIVE LECTURE TRANSCRIPT                       | [Concentrated ][  Neutral  ] |
|   00:00 Machine learning teaches computers... | Concentrated [=======] 76%   |
|                                               | Engaged      [=====  ] 52%   |
|                                               | Confused     [==     ] 14%   |
|                                               | Bored        [=      ]  8%   |
+-----------------------------------------------+------------------------------+
```
*Description:* Split 8/4 layout pairing the smart-board lecture and synced transcript with the webcam preview and strictly read-only 4-state **SESSION SIGNALS** card.

---

### 4.3 Final Interface Screenshots (After Implementation)

*Insert exported PNG screenshots into the designated frames below before final PDF/Word submission.*

| Figure ID | Screen Name | Figure Placeholder | Description (2–3 Lines) |
| :---: | :--- | :--- | :--- |
| **Figure 4.1** | Pre-Login Onboarding Slides (Slides 1–4) | `[ Insert Screenshot: fig_4_1_onboarding_slides.png ]` | Displays the full-screen dark horizontal sliding deck introducing FocusLearn, its two intelligent modes, v2.0 highlights (`15s Smart Liveness`, `Dual-Engine AI`), and the NUTECH project team credits. Persistent top-left **Login** and **Register** buttons allow instant navigation to Slide 5. |
| **Figure 4.2** | Authentication Dashboard (Slide 5) | `[ Insert Screenshot: fig_4_2_auth_dashboard.png ]` | Presents the centered **Sign in / Register** card supporting Student signup (university email and unique roll number) and passcode-protected Teacher signup (`FOCUSLEARN_FACULTY_PASSCODE`). Includes a **Back to Overview** button and inline validation feedback. |
| **Figure 4.3** | Live Classroom: Camera Signals & Roster Table | `[ Insert Screenshot: fig_4_3_live_classroom.png ]` | Shows the peer-to-peer WebRTC room, the strictly read-only **CAMERA SIGNALS / Current activity** card with real-time `Face in frame`, `Head movement signal`, and `Eye-open estimate` bars, and the untouched 8-column Teacher monitoring table synchronized with the 15-second absence rule. |
| **Figure 4.4** | Personal Study Engagement Monitor | `[ Insert Screenshot: fig_4_4_engagement_monitor.png ]` | Illustrates the interactive digital smart-board lecture, voice-synced transcript, live camera preview, and the read-only **SESSION SIGNALS / Current engagement** card powered by backend DeepFace frame analysis displaying `PRIMARY STATE`, `DOMINANT EMOTION`, and the 4 progress bars. |
| **Figure 4.5** | Synchronized Student Report & Exports | `[ Insert Screenshot: fig_4_5_student_report.png ]` | Exhibits the **Live Class Attendance & Camera Signals** card (`PRESENT / ACTIVE` or `ABSENT (15s Rule)`), 4-state engagement summary tiles, Recharts distribution bar chart, section-by-section breakdown table, and **Export CSV** / **Export JSON** buttons. |
| **Figure 4.6** | Teacher Analytics Dashboard | `[ Insert Screenshot: fig_4_6_teacher_dashboard.png ]` | Summarizes class-wide KPIs (`Students attended`, `Lecture reports`, `Average focus`, `Average quiz score`), displays the difficult-topics bar chart with instructional suggestions, and provides report inspection, editing, deletion, and notification controls. |

---

### 4.4 Navigation Flow Diagram

```mermaid
flowchart LR
    S1["Slide 1: Overview & Hero"] -->|"Next"| S2["Slide 2: Two Modes"]
    S2 -->|"Next"| S3["Slide 3: What's New"]
    S3 -->|"Next"| S4["Slide 4: Developed By"]
    S4 -->|"Next: Get Started"| S5["Slide 5: Login / Register"]
    S1 -.->|"Top-Left Login / Register"| S5
    S5 -.->|"Back to Overview"| S1

    S5 -->|"role == student"| SD["Student Dashboard\n(ActionButtons)"]
    S5 -->|"role == teacher"| TD["Teacher Dashboard\n(TeacherDashboard)"]

    SD --> EM["Engagement Monitor\n(Session Signals)"]
    SD --> CL_S["Live Classroom\n(Camera Signals + Tasks)"]
    SD --> SR["Student Report\n(Charts + CSV/JSON)"]
    SD --> AI["Summary / MCQ / Study Plan / Q&A"]

    TD --> CL_T["Live Classroom\n(Camera Signals + 8-Col Table)"]
    TD --> TA["Class Analytics\n(Difficult Topics + Edit/Delete)"]
    TD --> MAT["Upload Videos & PDFs"]
```

*Figure 4.7: Complete Pre-Login and Post-Login Application Navigation Flow.*

---

## 5. Implementation

### 5.1 Technology Stack

| Layer | Technology / Library | Version / Model | Purpose in FocusLearn |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React + Vite | React 18 / Vite 5 | Component-based SPA, fast HMR dev server, optimized production bundle & PWA support. |
| **Styling & Motion** | CSS3, Tailwind CSS, MUI, NextUI, Framer Motion | Tailwind 4 / MUI 7 | Dark/light themes, horizontal slide animations, accessible dialogs, and glassmorphic cards. |
| **Data Visualization** | Recharts | `recharts` 2.x | Interactive bar charts for Student Report 4-state distribution and Teacher difficult-topic analytics. |
| **Edge Liveness CV** | MediaPipe Tasks Vision | `@mediapipe/tasks-vision` 1.4.0 | Local browser face-landmark detection (`FaceLandmarker`) for `Face in frame`, `Head movement`, `Eye-open`, and 15s absence rule. |
| **Real-Time Media** | WebRTC + Google STUN | Browser Native API | Direct peer-to-peer unrecorded audio/video rooms (up to 6 participants) with Flask SDP/ICE relay. |
| **PDF Rendering** | PDF.js | `pdfjs-dist` 4.x | In-browser live PDF reader tracking scroll progress and focused-tab reading seconds. |
| **Backend Server** | Python Flask + Flask-CORS | Flask 2.3+ / Python 3.12 | REST API server handling auth, classrooms, WebRTC signaling, AI orchestration, and report syncing. |
| **Database** | SQLite 3 | Built-in (`sqlite3`) | Central relational persistence (`data/focuslearn.sqlite3`) with automatic startup schema migrations. |
| **Backend Emotion CV** | DeepFace + OpenCV + ONNX Runtime | DeepFace 0.0.106 / OpenCV 4.8+ | Real-time webcam frame decoding and 4-state engagement / dominant emotion inference. |
| **Audio Transcription** | SpeechRecognition + pydub + PyAudio | `speechrecognition` 3.10+ | Converts recorded WebM/WAV lecture audio into timestamped transcript segments. |
| **Generative AI (Primary)** | Google GenAI SDK | `gemini-2.5-flash` | Lecture summaries, targeted MCQs, study plans, and interactive Q&A chatbot. |
| **Generative AI (Fallback)** | Ollama (Local LLM) | `gemma4:e2b` | Local offline fallback for Ask Questions when Gemini is unreachable or unbilled. |
| **Security & Signing** | Werkzeug + itsdangerous + SHA-256 | Standard Flask Stack | Salted password hashing, expiring bearer tokens, and signed time-limited file resource links. |

---

### 5.2 System Architecture / Folder Structure

```text
Focus Learn Code File/
├── api_server.py                     # Main Flask REST API, auth, classrooms, WebRTC signaling, AI & reports
├── engagement_monitor.py             # DeepFace emotion engine, engagement scoring, safe JSON export
├── audiotranscription.py             # Audio chunking, WAV conversion & SpeechRecognition transcription
├── pose_question.py                  # Transcript-to-question logic for weak/confused lecture moments
├── convert_to_mcq_data.py            # Converts generated questions into structured MCQ JSON/JS format
├── modules/
│   └── utils.py                      # Gemini client initialization, prompting & JSON extraction helpers
├── frontend/
│   ├── public/                       # PWA manifest and static icon assets
│   ├── vite.config.js                # Vite + VitePWA + Capacitor configuration
│   └── src/
│       ├── App.jsx                   # Root application loader
│       ├── services/
│       │   └── api.js                # Centralized REST client with dynamic LAN host & auth headers
│       ├── data/
│       │   └── userReportData.js     # Default 4-state synchronized Student Report template
│       └── components/
│           ├── WebAuthGate.jsx/.css  # 5-slide horizontal onboarding + Student/Teacher login/register
│           ├── ActionButtons.jsx/.css# Student hub, synchronized Student Report & CSV/JSON export
│           ├── ClassroomWorkspace.jsx/.css # WebRTC room, read-only CAMERA SIGNALS card & 8-col roster
│           ├── FaceLivenessMonitor.jsx     # Local MediaPipe landmarker & 15-second static/no-face rule
│           ├── EngagementMonitor.jsx/.css  # Smart-board lecture & read-only SESSION SIGNALS card
│           ├── ClassroomPdfReader.jsx      # In-browser PDF viewer with reading progress tracking
│           ├── TeacherDashboard.jsx/.css   # Faculty KPIs, difficult-topic chart & report CRUD
│           ├── MCQSection.jsx              # Interactive quiz runner syncing score & weak topics
│           ├── QuestionAssistant.jsx       # Gemini + Ollama Q&A assistant UI
│           └── ThemeCustomizer.jsx         # Dark / Light theme palette switcher
├── data/
│   ├── focuslearn.sqlite3            # Central SQLite database
│   ├── classroom_uploads/            # Uploaded MP4/WebM recordings and PDF notes
│   ├── audio/                        # Recorded/uploaded session audio
│   ├── transcripts/                  # Generated lecture transcript JSON files
│   └── engagement/                   # Exported session engagement timeline JSON files
├── tests/
│   └── test_classrooms.py            # Automated unittest suite for classrooms, attendance & reports
├── requirements.txt                  # Python dependencies
├── .env                              # Environment configuration (GEMINI_API_KEY)
└── SRS_FocusLearn_NUTECH.md          # Complete IEEE SRS deliverable
```

---

### 5.3 Important Logic Overview & Key Code Snippets

**1. 15-Second Static Face / No-Movement Absence Rule (`FaceLivenessMonitor.jsx`):**
Compares consecutive nose-landmark positions (`frameDelta`) and blink detections every >= 400 ms. Any absence of face or continuous stillness >= 15 seconds sets `attendance_status = 'ABSENT'`; resumed movement resets the timer immediately.

```javascript
const STATIC_ABSENCE_SECONDS = 15
const MOVEMENT_DELTA_THRESHOLD = 0.0025

if (previousPoint) {
  const frameDelta = Math.hypot(nose.x - previousPoint.x, nose.y - previousPoint.y)
  if (frameDelta >= MOVEMENT_DELTA_THRESHOLD) movedThisFrame = true
}
if (movedThisFrame) lastMovementAt = now

const staticSeconds = Math.max(0, (now - lastMovementAt) / 1000)
const likelyStaticPhoto = staticSeconds >= STATIC_ABSENCE_SECONDS
const attendanceStatus = likelyStaticPhoto ? 'ABSENT' : 'PRESENT'
```

**2. Thread-Safe DeepFace Analysis & JSON Serialization Fix (`engagement_monitor.py` & `api_server.py`):**
Casts all NumPy `float32` scalars returned by DeepFace/ONNX Runtime into plain Python `float` values inside a per-session `threading.Lock()`, preventing `TypeError: Object of type float32 is not JSON serializable` HTTP 500 crashes and race conditions on concurrent requests.

```python
with lock:
    analyzed = monitor.analyze_frame(frame)
    scores = normalize_engagement_scores(monitor.current_scores)
    primary_state = max(scores, key=scores.get)
    emotion = str(monitor.dominant_emotion or 'neutral').strip().lower()
```

---

### 5.4 REST API Endpoints

| Method | Endpoint | Auth / Role | Request / Purpose | Key Response |
| :---: | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | Public | Server liveness check. | `{"status": "healthy"}` |
| `POST` | `/api/auth/register` | Public | Create Student (roll no.) or Teacher (`faculty_code`). | `201`: `{token, user}` |
| `POST` | `/api/auth/login` | Public | Authenticate email and password. | `200`: `{token, user}` |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile. | `200`: `{user}` |
| `POST` | `/api/auth/logout` | Authenticated | Revoke bearer token hash. | `200`: `{success: true}` |
| `GET/POST` | `/api/classrooms` | Auth / Teacher | List accessible classes or create a new class with join code. | `200`/`201`: classroom list/object |
| `POST` | `/api/classrooms/join` | Student | Join active class by unique code. | `200`: classroom payload |
| `PATCH` | `/api/classrooms/<id>` | Teacher | Rename classroom. | `200`: updated classroom |
| `POST` | `/api/classrooms/<id>/archive` | Teacher | Archive or restore classroom. | `200`: updated classroom |
| `POST` | `/api/classrooms/<id>/live` | Teacher | Start or stop live WebRTC run. | `200`: live state |
| `POST` | `/api/classrooms/<id>/telemetry` | Student | Submit camera status, movement, EAR & static timer (15s rule). | `200`: `attendanceStatus`, timers |
| `GET` | `/api/classrooms/<id>/attendance` | Teacher | Fetch live 8-column roster metrics & participation scores. | `200`: `{students: [...]}` |
| `POST` | `/api/classrooms/<id>/sync-report` | Student | Idempotently upsert live class camera signals & attendance into `web_reports`. | `200`: `{reportId, liveClassActivity}` |
| `GET/POST` | `/api/classrooms/<id>/tasks` | Auth / Teacher | List or push live PDF / question tasks. | `200`/`201`: task payload |
| `POST` | `/api/classrooms/<id>/resources` | Teacher | Upload MP4/WebM (250 MB) or PDF (25 MB) file. | `201`: resource metadata |
| `POST` | `/api/classrooms/<id>/resources/<rid>/link` | Member | Issue signed temporary URL for video/PDF access. | `200`: `{path}` |
| `DELETE` | `/api/classrooms/<id>/resources/<rid>` | Teacher | Permanently delete mistakenly uploaded video. | `200`: `{success: true}` |
| `GET/POST` | `/api/classrooms/<id>/signals` | Member | Poll or post WebRTC `offer`, `answer`, and `ice` signals. | `200`: signal queue |
| `POST` | `/api/engagement/start` | Student | Initialize DeepFace monitor & audio recording session. | `200`: `{sessionId}` |
| `POST` | `/api/engagement/frame` | Student | Analyze single webcam JPEG frame via DeepFace (thread-locked). | `200`: `scores`, `primaryState`, `dominantEmotion` |
| `POST` | `/api/engagement/stop` | Student | Stop session, export safe JSON, transcribe audio. | `200`: `avgScores`, `transcript` |
| `POST` | `/api/lecture/summary` | Student | Generate Gemini lecture summary (offline fallback). | `200`: summary JSON |
| `POST` | `/api/lecture/mcqs` | Student | Generate practice MCQs (offline fallback). | `200`: MCQ array |
| `POST` | `/api/lecture/question` | Student | Answer student question (Gemini -> Ollama fallback). | `200`: `{answer}` |
| `POST` | `/api/report/generate` | Student | Generate synchronized 4-state AI learning report. | `200`: report JSON |
| `POST` | `/api/student/reports` | Student | Persist session report & 4-state metrics in SQLite. | `201`: `{reportId}` |
| `PATCH` | `/api/student/reports/<sid>` | Student | Update saved report with quiz score, weak topics, or notes. | `200`: `{success: true}` |
| `GET` | `/api/teacher/analytics` | Teacher | Retrieve class KPIs, difficult topics & all student reports. | `200`: `{students, reports, topics}` |
| `PATCH/DELETE` | `/api/teacher/reports/<rid>` | Teacher | Edit or permanently delete a selected report. | `200`: `{success: true}` |

---

## 6. Testing

### 6.1 Test Plan

FocusLearn follows a multi-layer testing strategy covering:

1. **Unit & Backend API Integration Testing:** Executed via Python `unittest` (`tests/test_classrooms.py`) against isolated temporary SQLite databases and upload directories to validate authentication, faculty passcode enforcement, classroom lifecycle, signed file access, 15-second/threshold attendance transitions, video/PDF tracking, and teacher report CRUD.
2. **Computer Vision & Serialization Verification:** Validated syntax compilation (`python -m py_compile api_server.py engagement_monitor.py`), live DeepFace frame inference, and plain-float JSON export stability under concurrent requests.
3. **Frontend Build & UI Functional Verification:** Validated production compilation (`npm run build` via Vite), responsive dark/light layout behavior, horizontal onboarding slide navigation, read-only AI signal enforcement, CSV/JSON exports, and LAN mobile browser connectivity.
4. **End-to-End Live Demonstration Checks:** Manual verification of Student and Teacher accounts across desktop and mobile browsers on the same Wi-Fi network.

---

### 6.2 Test Cases Matrix

| TC ID | Description | Preconditions | Test Steps | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **TC-01** | Student registration with unique roll number | Backend & frontend running; email unused. | 1. Open Slide 5 -> Register -> Student. 2. Enter name, email, roll no. `F25605109`, password. 3. Submit. | HTTP 201 returned; bearer token stored; Student dashboard loads. | Account created and routed to Student hub with valid token. | **PASS** |
| **TC-02** | Faculty signup passcode enforcement | `FOCUSLEARN_FACULTY_PASSCODE` set on API server. | 1. Register as Teacher with wrong passcode. 2. Retry with valid passcode. | Wrong passcode rejected (HTTP 403); valid passcode succeeds (HTTP 201) and opens Teacher Dashboard. | Invalid passcode blocked; valid passcode authenticated. | **PASS** |
| **TC-03** | Pre-login horizontal slide onboarding | Logged-out browser session. | 1. Load site root. 2. Click `Next ->` through Slides 1–5. 3. Click top-left `Register` from Slide 1. | Slides animate left smoothly with zero desktop vertical scroll; `Register` jumps directly to Slide 5 Register tab. | All 5 slides transitioned cleanly; navbar shortcuts worked as specified. | **PASS** |
| **TC-04** | Classroom creation, join, rename & archive | Authenticated Teacher and Student accounts. | 1. Teacher creates class and shares code. 2. Student joins with code. 3. Teacher renames and archives class. | Student sees class when active; after archive, class and signed links become inaccessible to Student while retained for Teacher. | Class created, joined, renamed, archived, and access-gated properly. | **PASS** |
| **TC-05** | Classroom video/PDF upload & video deletion | Active classroom created by Teacher. | 1. Upload valid PDF (< 25 MB) and MP4 (< 250 MB). 2. Open signed links. 3. Delete uploaded MP4. | Files persist in `data/classroom_uploads/`; deleted video and its access link return HTTP 404; PDF remains intact. | Upload, preview, and video-only deletion verified cleanly. | **PASS** |
| **TC-06** | WebRTC P2P live room & camera signals | Live class started by Teacher; Student joined with camera. | 1. Both click Enable camera. 2. Verify P2P video tiles. 3. Inspect `CAMERA SIGNALS` card on both views. | Direct P2P video connects (up to 6 peers); both views render read-only `Face in frame`, `Head movement signal`, and `Eye-open estimate`. | P2P tiles and read-only Camera Signals rendered without manual controls. | **PASS** |
| **TC-07** | 15-second static / no-face `ABSENT` rule | Student live in class with active MediaPipe check. | 1. Step out of frame (or remain motionless) for 15 continuous seconds. 2. Resume head movement. | After 15 s, status flips to `ABSENT` in Student card and Teacher 8-col roster; resuming movement resets timer to `PRESENT / ACTIVE`. | Triggered `ABSENT` at 15 s and recovered to `PRESENT / ACTIVE` on movement. | **PASS** |
| **TC-08** | Live class telemetry sync to Student Report | Student completed live class segment. | 1. Leave live class or wait for auto-sync. 2. Open Student Report. 3. Verify API response. | `POST /api/classrooms/<id>/sync-report` returns HTTP 200 (no 409/500); Student Report displays attendance badge and 3 camera metric bars. | Report synced idempotently with HTTP 200 and accurate live class metrics. | **PASS** |
| **TC-09** | DeepFace live frame analysis (`SESSION SIGNALS`) | Student opened Engagement Monitor with webcam. | 1. Click Start monitoring. 2. Wait 2–4 seconds. 3. Observe `SESSION SIGNALS` card. | `POST /api/engagement/frame` returns plain-float 4-state scores; `PRIMARY STATE`, `DOMINANT EMOTION`, and 4 bars update automatically without staying stuck on `Detecting...`. | Live AI values populated and updated automatically; no manual overrides present. | **PASS** |
| **TC-10** | Session stop & `float32` serialization safety | Active Engagement Monitor session with analyzed frames. | 1. Record 10+ seconds. 2. Click End session. 3. Inspect exported JSON and Student Report. | `POST /api/engagement/stop` returns HTTP 200 (no `float32` TypeError); valid JSON written; Student Report reflects exact synchronized 4-state scores. | Session stopped cleanly with HTTP 200 and valid exported timeline JSON. | **PASS** |
| **TC-11** | Dual-engine AI Q&A & offline note/quiz fallback | Completed session transcript; Gemini unavailable or enabled. | 1. Generate Lecture Summary and MCQs. 2. Submit question in Ask Questions. | Gemini returns structured JSON/answers when online; Ollama (`gemma4:e2b`) handles Q&A fallback and deterministic builders handle offline summaries/MCQs. | Graceful AI responses and fallback notices verified. | **PASS** |
| **TC-12** | Student CSV/JSON export & Teacher report CRUD | Saved student report exists in SQLite. | 1. Student clicks Export CSV and Export JSON. 2. Teacher edits score/notes via dashboard. 3. Teacher deletes test report. | Downloads contain 4-state scores + live class attendance; Teacher updates persist; unauthorized delete returns HTTP 403; deleted report clears from analytics. | Exports matched UI values; Teacher CRUD and RBAC enforced properly. | **PASS** |

---

### 6.3 Testing Tools Used

| Tool | Category | Usage |
| :--- | :--- | :--- |
| **Python `unittest`** | Automated API & Integration Testing | Executes `tests/test_classrooms.py` with Flask `test_client()` and isolated temp SQLite DBs. |
| **Vite Production Build (`npm run build`)** | Static & Bundle Verification | Detects JSX syntax, missing import, CSS, and PWA bundling issues. |
| **Python `py_compile`** | Static Syntax Validation | Verifies backend Python modules (`api_server.py`, `engagement_monitor.py`). |
| **Chrome DevTools (Network & Console)** | UI, Media & API Debugging | Inspects HTTP status codes, JSON payloads, WebRTC signaling, and frame-analysis latency. |
| **Manual Cross-Device Testing (PC + Mobile)** | Compatibility & LAN Testing | Verifies mobile layout and dynamic LAN API resolution over local Wi-Fi. |

---

## 7. Deployment

### 7.1 Deployment Method

FocusLearn is deployed as a **local/LAN full-stack web application** alongside a **public GitHub repository** for source control, evaluation, and reproducibility:

- **Shared API Host:** A single instance of `api_server.py` binds to `0.0.0.0:8000`, centralizing SQLite (`data/focuslearn.sqlite3`) and uploaded classroom media (`data/classroom_uploads/`).
- **Frontend Server:** Vite serves the React SPA on `0.0.0.0:5173`, with automatic backend URL resolution (`window.location.hostname:8000`) allowing laptops and mobile devices on the same Wi-Fi network to share live state immediately.
- **Production Hardening Note:** For public internet deployment, host the frontend over HTTPS (e.g., Vercel / Netlify), the Flask API over HTTPS (e.g., Render / Railway / VPS with Gunicorn), configure `VITE_API_URL`, and provision a dedicated TURN server alongside STUN for restrictive NAT networks.

---

### 7.2 GitHub Repository Link & Collaborator Confirmation

- **Public GitHub Repository URL:** `https://github.com/<your-username>/FocusLearn` *(Replace with exact live public repository URL before final submission.)*
- **Instructor Collaborator Added:** **Mr. Naveed Yousuf** — GitHub Username: `@<instructor-github-username>` *(Confirm collaborator invitation status as Accepted before 30 December 2026.)*

---

### 7.3 Live Demo Link / Execution Instructions

- **Live Demo Mode:** Demonstrated locally / over LAN (`http://localhost:5173` on host PC; `http://<HOST-LAN-IP>:5173` on mobile devices connected to the same Wi-Fi network).

**Terminal 1 — Backend API Server (Windows PowerShell):**
```powershell
cd "C:\Users\Muhammad Haris\Downloads\Focus Learn Code File"
$env:FOCUSLEARN_FACULTY_PASSCODE = "choose-a-private-faculty-code"
.\venv\Scripts\python.exe api_server.py
```

**Terminal 2 — Frontend Web Application (Windows PowerShell):**
```powershell
cd "C:\Users\Muhammad Haris\Downloads\Focus Learn Code File\frontend"
npm run dev -- --host 0.0.0.0
```

**Optional — Run Automated Backend Test Suite:**
```powershell
.\venv\Scripts\python.exe -m unittest tests\test_classrooms.py
```

**Optional — Enable Local Ollama Fallback (Windows):**
```powershell
ollama pull gemma4:e2b
```

*(For mobile camera/microphone access over plain HTTP LAN IP during testing, enable `chrome://flags/#unsafely-treat-insecure-origin-as-secure` with `http://<HOST-LAN-IP>:5173`, or expose both ports over HTTPS via `cloudflared` / `ngrok`.)*

---

## 8. Future Enhancements

1. **Managed TURN Server & SFU Scaling:** Integrate a TURN relay (`coturn`) and Selective Forwarding Unit (e.g., LiveKit or mediasoup) to scale live WebRTC classrooms smoothly beyond 6 participants across restrictive institutional firewalls.
2. **PostgreSQL & Object Storage Migration:** Migrate SQLite and local uploads to managed PostgreSQL and S3-compatible object storage for multi-instance horizontal scaling and automated cloud backups.
3. **Adaptive In-Lecture Micro-Quizzes:** Trigger optional real-time comprehension pop-up polls inside live classrooms when aggregate class confusion or reading drop-offs rise.
4. **Institution SSO & Automated Email Verification:** Support university Google/Microsoft OAuth2 login and email-based password reset flows.
5. **Multilingual Speech Transcription:** Upgrade speech-to-text from Google Web Speech API to local/cloud Whisper models supporting English, Urdu, and code-switched academic lectures.
6. **Native Mobile Packaging:** Complete Android/iOS store builds using the existing Capacitor configuration (`frontend/capacitor.config.json`) with push notifications for upcoming live classes and newly published PDFs.

---

## 9. Conclusion

**FocusLearn** successfully addresses three core challenges of modern digital education—silent student confusion, unmonitored live classroom participation, and generic post-lecture revision—by delivering a cohesive, privacy-conscious, full-stack Software Engineering solution.

Through strict application of the SDLC (Problem Identification, IEEE Requirements Specification, UML & Database Modeling, Iterative Implementation, Testing, and Deployment), the team delivered:

- A polished, zero-scroll **5-slide horizontal pre-login onboarding experience** leading into role-protected Student and Faculty authentication.
- **Live WebRTC classrooms** supporting peer-to-peer unrecorded audio/video, shared PDF/video materials, live question tasks, an intact 8-column Teacher monitoring roster, and a read-only **CAMERA SIGNALS** card governed by an automatic **15-second static/no-face absence rule**.
- A standalone **Personal Study Engagement Monitor** featuring a read-only **SESSION SIGNALS** card powered by thread-safe backend **DeepFace** frame analysis alongside smart-board voice playback and transcription.
- A **dual-engine AI Study Companion** (**Gemini 2.5 Flash** with **Ollama `gemma4:e2b`** and offline fallbacks) generating lecture notes, targeted MCQs, and interactive Q&A.
- **Synchronized Student and Teacher analytics dashboards** with Recharts visualizations, live class attendance cards, and CSV/JSON exports.

**Key Learning Outcomes:** The team gained practical mastery of IEEE SRS authorship, UML modeling, WebRTC signaling, edge vs. server computer-vision trade-offs, thread-safe NumPy/JSON serialization, SQLite schema evolution, RBAC security, and collaborative Git-based software engineering.

---

## 10. References

[1] IEEE, "IEEE Recommended Practice for Software Requirements Specifications," *IEEE Std 830-1998*, pp. 1–40, Oct. 1998, doi: 10.1109/IEEESTD.1998.88286.

[2] R. S. Pressman and B. R. Maxim, *Software Engineering: A Practitioner's Approach*, 9th ed. New York, NY, USA: McGraw-Hill Education, 2020.

[3] I. Sommerville, *Software Engineering*, 10th ed. Boston, MA, USA: Pearson, 2016.

[4] Meta Open Source, "React — The Library for Web and Native User Interfaces," *React Documentation*. Available: https://react.dev/ (accessed Dec. 2026).

[5] Pallets Projects, "Flask Web Development, One Drop at a Time," *Flask 3.x Documentation*. Available: https://flask.palletsprojects.com/ (accessed Dec. 2026).

[6] W3C, "WebRTC 1.0: Real-Time Communication Between Browsers," *W3C Recommendation*. Available: https://www.w3.org/TR/webrtc/ (accessed Dec. 2026).

[7] Google AI for Developers, "MediaPipe Face Landmarker Guide," *Google AI Edge Documentation*. Available: https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker (accessed Dec. 2026).

[8] S. I. Serengil and A. Ozpinar, "LightFace: A Hybrid Deep Face Recognition Framework," in *Proc. Innovations in Intelligent Systems and Applications Conf. (ASYU)*, Istanbul, Turkey, 2020, pp. 23–27.

[9] Google AI for Developers, "Gemini API — Text Generation & Structured Outputs," *Google GenAI SDK Documentation*. Available: https://ai.google.dev/gemini-api/docs (accessed Dec. 2026).

[10] Ollama, "Ollama Documentation — Run Large Language Models Locally," Available: https://ollama.com/download (accessed Dec. 2026).

[11] SQLite Consortium, "SQLite Documentation," Available: https://www.sqlite.org/docs.html (accessed Dec. 2026).

[12] Mozilla PDF.js Contributors, "PDF.js — A General-Purpose Web Standards-Based Platform for Parsing and Rendering PDFs," Available: https://mozilla.github.io/pdf.js/ (accessed Dec. 2026).

[13] M. Naveed Yousuf, *Software Engineering (CS25-A, Semester 3) — CLO-4 PBL Guidelines & SRS Template*, Dept. of Computer Science, National University of Technology (NUTECH), Islamabad, Dec. 2026.
