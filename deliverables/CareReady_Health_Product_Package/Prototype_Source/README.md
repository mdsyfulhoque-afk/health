# CareReady Health prototype

A self-contained front-end prototype for the CareReady Health patient–doctor communication concept.

## Included in this prototype

- Patient overview with connected health metrics and care-plan progress
- Secure messaging inbox with a functional message composer
- Appointment dashboard with booking modal, upcoming visit, and schedule timeline
- Personalized care plan view
- Health-record summary view
- Responsive layout for desktop and mobile widths
- Privacy-first visual language and interaction copy

## Run locally

Open `index.html` directly in a browser, or serve the folder with any static web server:

```powershell
python -m http.server 4173
```

Then visit `http://localhost:4173`.

This is a UI prototype only. It does not store real patient information, make clinical decisions, authenticate users, or connect to live EHR, wearable, payment, or video systems. Those capabilities require a security-reviewed backend, consent flows, audit logging, clinical governance, and applicable healthcare compliance work.
