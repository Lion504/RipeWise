# Sprint 1 Backlog

**Sprint period:** 22 October – 5 November 2026  
**Team members (initials):** TM(Tamseela Mahmood) · AI(Aroush Irfan) · TA(Taysa Abinader) · TL(Yongzhi Wang)  
**Sprint status:** Complete sprint

---

## Sprint Goal

Deliver a working end-to-end banana assessment pipeline: a user can photograph a banana, the backend sends the image to a local Qwen vision model through LangChain, the model calls reviewed SQLite guide tools, and a structured scan result is returned and stored. The sprint must also demonstrate external API integration (Fruityvice) and basic mobile interaction, with evaluation evidence recorded.

---

## Sprint Backlog

| ID | Product Backlog item | Label | Owner | Estimate | Status 
|---|---|---|---|---|---|
| SCRUM-11 | Build the project setup | Project setup and infrastructure | TL | — | ✅ Done | Repository structure
| SCRUM-12 | Inspect and document the dataset | Project setup and infrastructure | — | — | ✅ Done 
| SCRUM-18 | Integrate Qwen through LangChain | Model integration and LLM | AI | — | ✅ Done |
| SCRUM-21 | Handle backend API system | Backend | TM | — | ✅ Done 
| SCRUM-23 | Create representative test cases early | Evaluation, safety, and testing | — | — | ✅ Done 
| SCRUM-26 | Demonstrate a basic MCP integration | Backend | TM | — | ✅ Done 
| SCRUM-31 | Create basic backend functionality | Backend | TM | — | ✅ Done 
| SCRUM-33 | Build the database | Course integration and documentation | TA | — | ✅ Done 
| SCRUM-34 | Write a basic banana guide | Fruit image classification | TA | — | ✅ Done 
| SCRUM-35 | Give AI tools to read the database | Backend | TA | — | ✅ Done 
| SCRUM-39 | Evaluate the model metrics | Model integration and LLM | AI | — | ✅ Done 
| SCRUM-17 | Basic upload and analyze a fruit image | Evaluation, safety, and testing | TL | — | 🔲 To Do
| SCRUM-36 | Build the first version of phone app | Course integration and documentation | TL | — | 🔄 In Progress 
| SCRUM-38 | Sprint 1 update the GitHub documentation, presentation, backlog | Course integration and documentation | — | — | 🔄 In Progress 


---

## Blockers

| Item | Blocker | Status |
|---|---|---|
| SCRUM-17 / SCRUM-36 | Local Qwen 0.8B model produces `INVALID_MODEL_RESPONSE` for most photos (10 of 20 on the BananaImageBD smoke set); format errors prevent a consistent mobile demo | Carry forward to Sprint 2 |
| SCRUM-36 | Android mobile app build not yet verified on Windows; native setup (JDK/SDK paths) must be qualified per machine | In Progress |

---

## Scrum events

### Sprint Planning

Sprint Goal and scope agreed on 22 October 2026. The team selected 14 items covering backend setup, model integration, database, tools, evaluation, and a first version of the mobile app. MCP integration (SCRUM-26) was included as a Sprint 1 item following the course Week 1–3 outline. Android phone app (SCRUM-36) and documentation (SCRUM-38) were carried over from planning as lower-priority items to complete before the Sprint Review.

### Daily Scrum / progress check-ins

The team synchronized regularly during the sprint week to surface blockers and adjust plans. Key adjustments: model format errors discovered during E-05 and E-06 led to adding SCRUM-39 (model metrics evaluation) to capture evidence before the review; SCRUM-17 was deprioritized after the model reliability issues became clear.

### Sprint Review

Held at the end of the sprint (4 November 2026). See [`docs/SPRINT_1_REVIEW.md`](SPRINT_1_REVIEW.md) for completed and unfinished items, feedback received, and backlog changes.

### Sprint Retrospective

See 4Ls retrospective in [`docs/SPRINT_1_REVIEW.md`](SPRINT_1_REVIEW.md).

