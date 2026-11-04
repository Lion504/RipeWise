# Sprint 1 Backlog

**Sprint period:** 22 October – 4 November 2026  
**Team members (initials):** TM(Tamseela Mahmood) · AI(Aroush Irfan) · TA(Taysa Abinader) · TL(Yongzhi Wang)  
**Sprint status:** Complete sprint

---

## Sprint Goal

Deliver a working end-to-end banana assessment pipeline: a user can photograph a banana, the backend sends the image to a local Qwen vision model through LangChain, the model calls reviewed SQLite guide tools, and a structured scan result is returned and stored. The sprint must also demonstrate external API integration (Fruityvice) and basic mobile interaction, with evaluation evidence recorded.

---
## Sprint 1 Team Responsibilities

| Team Member | Responsibilities | Role
|---|---|---| 
| Aroush Irfan | Model integration and LLM | Developer
| Tamseela Mahmood | Backend | Scrum Master
| Taysa Abinader | Database | Developer
| Yongzhi Wang | Mobile app development and collaborating with a local AI model | Owner |

---
## Sprint Backlog

| ID | Product Backlog item | Label | Owner | Estimate | Status |
|---|---|---|---|---|---|
| SCRUM-11 | Build the project setup | Project setup and infrastructure | TL | — | ✅ Done |
| SCRUM-12 | Inspect and document the dataset | Project setup and infrastructure | — | — | ✅ Done |
| SCRUM-18 | Integrate Qwen through LangChain | Model integration and LLM | AI | — | ✅ Done |
| SCRUM-21 | Handle backend API system | Backend | TM | — | ✅ Done |
| SCRUM-23 | Create representative test cases early | Evaluation, safety, and testing | — | — | ✅ Done |
| SCRUM-26 | Demonstrate a basic MCP integration | Backend | TM | — | ✅ Done |
| SCRUM-31 | Create basic backend functionality | Backend | TM | — | ✅ Done |
| SCRUM-33 | Build the database | Course integration and documentation | TA | — | ✅ Done |
| SCRUM-34 | Write a basic banana guide | Fruit image classification | TA | — | ✅ Done |
| SCRUM-35 | Give AI tools to read the database | Backend | TA | — | ✅ Done |
| SCRUM-39 | Evaluate the model metrics | Model integration and LLM | AI | — | ✅ Done |
| SCRUM-17 | Basic upload and analyze a fruit image | Evaluation, safety, and testing | TL | — | ✅ Done |
| SCRUM-36 | Build the first version of phone app | Course integration and documentation | TL | — | ✅ Done |
| SCRUM-38 | Sprint 1 update the GitHub documentation, presentation, backlog | Course integration and documentation | — | — | ✅ Done |


---

## Blockers & Challenges

| Item | Challenge / Blocker Encountered | Sprint 1 Resolution & Outcome |
|---|---|---|
| SCRUM-17 / SCRUM-36 | Local Qwen 0.8B model produces `INVALID_MODEL_RESPONSE` on certain photos (10 of 20 on the smoke set); format errors affect mobile consistency | Completed baseline upload and analysis flow; documented error handling and evaluated metrics under SCRUM-39. Stricter JSON schema enforcement and model tuning logged for Sprint 2 |
| SCRUM-36 | Android native build setup differs across developer platforms | Completed first version of mobile app running via Expo over local Wi-Fi; standalone native packaging verified as next step |

---

## Scrum events

### Sprint Planning

Sprint Goal and scope agreed on 22 October 2026. The team selected 14 items covering backend setup, model integration, database, tools, evaluation, and a first version of the mobile app. MCP integration (SCRUM-26) was included as a Sprint 1 item following the course Week 1–3 outline. Android phone app (SCRUM-36) and documentation (SCRUM-38) were carried over from planning as lower-priority items to complete before the Sprint Review.

### Daily Scrum / progress check-ins

The team synchronized regularly during the sprint week to surface blockers and adjust plans. Key adjustments: model format errors discovered during E-05 and E-06 led to adding SCRUM-39 (model metrics evaluation) to capture systematic evidence before the review; SCRUM-17 and SCRUM-36 baseline functionality was completed and evaluated.

### Sprint Review

Held at the end of the sprint (4 November 2026). See [`docs/SPRINT_1_REVIEW.md`](SPRINT_1_REVIEW.md) for completed items, evaluation summary, and feedback received.

### Sprint Retrospective

See 4Ls retrospective in [`docs/SPRINT_1_REVIEW.md`](SPRINT_1_REVIEW.md).

