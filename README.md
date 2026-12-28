# RentBook
Rent management app. All pages share one data store (assets/app.js, saved in this browser).

Run: `python -m http.server 8000`, open http://localhost:8000/login.html

Flow: Property, Room, Tenant, Billing (with meter calculator), History, Dashboard and Reports.

Limitations: data stays in one browser (use Settings, Download backup). Login is client-side only.
