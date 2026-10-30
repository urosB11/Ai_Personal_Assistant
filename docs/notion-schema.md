# Notion workspace schema

## Databases

### Projects

| Property | Type | Purpose |
| --- | --- | --- |
| Name | Title | Project name |
| Status | Select | Idea, Active, Paused, Completed |
| Objective | Text | Desired outcome |
| Target date | Date | Optional deadline |
| Current phase | Relation / rollup | Phase presented in briefings |

### Phases

| Property | Type | Purpose |
| --- | --- | --- |
| Name | Title | Phase name |
| Project | Relation | Parent project |
| Order | Number | Sequence |
| Status | Select | Planned, Active, Blocked, Done |
| Completion rule | Text | Evidence needed to finish |

### Project tasks

| Property | Type | Purpose |
| --- | --- | --- |
| Name | Title | Specific work item |
| Project | Relation | Parent project |
| Phase | Relation | Phase it advances |
| Status | Select | Inbox, Next, In progress, Waiting, Done |
| Priority | Select | High, Medium, Low |
| Due date | Date | Optional due date |

## Briefing rule

Report the active phase of each active project and up to three tasks that belong to it. Do not calculate a percentage until the completion rule and task-count policy are agreed.

