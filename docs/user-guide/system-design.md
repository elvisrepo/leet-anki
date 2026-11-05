Open [Practice → System Design](/system-design) to work through architecture problems. The workspace combines the problem, a structured framework, a drawing board, and your review.

## Use the runbook

The Framework tab guides a design through nine phases:

1. Requirements
2. Core entities
3. API design
4. Data flow, when useful
5. High-level design
6. Scale gate
7. Deep dives
8. Reliability sweep
9. Wrap-up

Each phase includes prompts, a goal, output checklists, questions, and common pitfalls. Use these to structure your explanation and decisions, rather than treating the checklist as the solution.

## Move through a session

Choose a phase, then start or resume its timer. Pause when you need to stop, and use **Complete & next** when you have reached the phase's output.

The default phase budgets form a 40-minute plan. You can spend your time according to the problem. Data flow is optional for designs that do not need a separate flow discussion; skipping it does not automatically redistribute its time.

Runbook checklists and calculator edits are session-local. Do not rely on them as a saved document after leaving or restarting the session. Put decisions you want to retain in your notes, drawing, and logged attempt.

## Sketch the reasoning

Use the board to show the main components, requests, data ownership, and failure boundaries. Explain why a component exists and what requirement it serves.

During a deep dive, connect a choice to a concrete requirement or bottleneck. Include the trade-off: consistency, latency, availability, cost, operational complexity, or capacity.

The Playbook provides related reference material. The scale calculator helps estimate traffic, storage, cache behavior, and server counts. Its numbers depend on your assumptions; they are estimates, not measured capacity guarantees.

## Review the attempt

When logging the attempt, review both the design and how you explained it. Capture decisions that were unclear, assumptions you missed, and a follow-up to practice.

Use a note for a reusable explanation, such as a replication trade-off. Use a recall card for a focused question, such as **When would I choose asynchronous replication?** Link it back to the relevant source or problem when possible.

## Arrange your design workspace

Problem, Framework, Drawing board, and Review are movable panes. Drag a tab to an edge to split it, or onto another tab bar to stack it. The default layout stacks Problem and Framework on the left and places the drawing and review beside them.

Use **Add pane** to reopen a closed pane or add the desktop Browser, terminal, or Herdr session. Double-click a tab to maximize or restore it. Closing a pane keeps its content and session state; moving or restoring layouts keeps the same drawing canvas.

Your arrangement is remembered for each problem on this device. Name and save layouts to switch between arrangements, or choose **Reset panes** to return to the default. Runbook and review edits stay available while rearranging the current session; runbook checklists and calculator edits still reset when you leave or reload the session.
