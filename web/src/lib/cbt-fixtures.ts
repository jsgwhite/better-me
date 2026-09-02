import type {
  ActivityLog,
  BehaviouralExperiment,
  CostBenefit,
  CbtArtefact,
  DownwardArrow,
  ThoughtRecord,
} from "./cbt";

export const SESSION_PHASES = [
  {
    id: "mood_check",
    label: "Mood check",
    purpose: "Notice how the week has been and what feels most important today.",
    typicalMinutes: "2-5",
  },
  {
    id: "bridge",
    label: "Bridge from last time",
    purpose: "Connect last session's plan with what happened during the week.",
    typicalMinutes: "2-3",
  },
  {
    id: "agenda",
    label: "Set the agenda",
    purpose: "Agree on the small number of things to make room for today.",
    typicalMinutes: "3-5",
  },
  {
    id: "homework_review",
    label: "Review last week's practice",
    purpose: "Look at what was tried, what got in the way, and what was learned.",
    typicalMinutes: "5-10",
  },
  {
    id: "work",
    label: "Do the main work",
    purpose: "Spend focused time testing a useful new way of responding to the problem.",
    typicalMinutes: "20-30",
  },
  {
    id: "summary",
    label: "Pause and summarise",
    purpose: "Gather the key point before moving on to the next part of the conversation.",
    typicalMinutes: "1-2",
  },
  {
    id: "feedback",
    label: "Share feedback",
    purpose: "Check what was useful and what could make the next meeting better.",
    typicalMinutes: "2-3",
  },
  {
    id: "new_homework",
    label: "Choose next steps",
    purpose: "Pick a clear, manageable practice to try before the next session.",
    typicalMinutes: "3-5",
  },
] as const;

type SessionPhaseId = (typeof SESSION_PHASES)[number]["id"];

export interface CbtSession {
  id: string;
  interventionId: string;
  ordinal: number;
  date: string;
  phase: SessionPhaseId;
  status: "complete" | "in_progress" | "abandoned";
  moodBefore: number | null;
  moodAfter: number | null;
  agenda: string[];
  summary: string;
  artefactIds: string[];
  transcriptStatus: "none" | "recorded" | "transcribed";
}

const interventionId = "intervention-sleep-anxiety";

export const sessions: CbtSession[] = [
  {
    id: "sleep-session-1",
    interventionId,
    ordinal: 1,
    date: "2026-07-21",
    phase: "new_homework",
    status: "complete",
    moodBefore: 4,
    moodAfter: 6,
    agenda: ["Map the worry about sleep", "Notice what happens at bedtime", "Choose one experiment"],
    summary: "The fear of a bad night grows when tomorrow feels high stakes. We agreed to track the prediction rather than fight the clock.",
    artefactIds: ["sleep-thought-1", "sleep-arrow-1"],
    transcriptStatus: "none",
  },
  {
    id: "sleep-session-2",
    interventionId,
    ordinal: 2,
    date: "2026-07-28",
    phase: "new_homework",
    status: "complete",
    moodBefore: 5,
    moodAfter: 4,
    agenda: ["Review the first sleep log", "Test the belief that tiredness ruins work", "Plan a morning routine"],
    summary: "A late night before a presentation made the week feel worse, but the presentation still went acceptably. We separated being tired from being unable to cope.",
    artefactIds: ["sleep-thought-2", "sleep-experiment-1", "sleep-activity-1"],
    transcriptStatus: "transcribed",
  },
  {
    id: "sleep-session-3",
    interventionId,
    ordinal: 3,
    date: "2026-08-04",
    phase: "new_homework",
    status: "complete",
    moodBefore: 3,
    moodAfter: 7,
    agenda: ["Review the night-time reset", "Look at the work deadline worry", "Try a balanced response"],
    summary: "Getting out of bed to read quietly reduced the struggle with wakefulness. The helpful shift was allowing rest to count even when sleep did not arrive immediately.",
    artefactIds: ["sleep-experiment-2", "sleep-thought-3"],
    transcriptStatus: "none",
  },
  {
    id: "sleep-session-4",
    interventionId,
    ordinal: 4,
    date: "2026-08-11",
    phase: "new_homework",
    status: "complete",
    moodBefore: 6,
    moodAfter: 7,
    agenda: ["Review the second experiment", "Examine the cost of checking the clock", "Keep the useful parts of the routine"],
    summary: "The clock-checking loop was keeping work worries alive. Removing the clock from view made one difficult night less frightening than expected.",
    artefactIds: ["sleep-cost-1", "sleep-thought-4"],
    transcriptStatus: "transcribed",
  },
  {
    id: "sleep-session-5",
    interventionId,
    ordinal: 5,
    date: "2026-08-18",
    phase: "feedback",
    status: "complete",
    moodBefore: 7,
    moodAfter: 6,
    agenda: ["Review what is holding up", "Plan for the busy work week", "Decide what to continue"],
    summary: "A run of early meetings brought the worry back. The plan worked better when it was treated as a flexible routine, not another work task to get perfect.",
    artefactIds: ["sleep-thought-5"],
    transcriptStatus: "transcribed",
  },
  {
    id: "sleep-session-6",
    interventionId,
    ordinal: 6,
    date: "2026-08-25",
    phase: "work",
    status: "in_progress",
    moodBefore: 6,
    moodAfter: null,
    agenda: ["Check the return of Sunday-night worry", "Compare rest with sleep perfection", "Build a plan for the next deadline"],
    summary: "We have started looking at the latest deadline worry and have not yet chosen the next practice.",
    artefactIds: [],
    transcriptStatus: "none",
  },
];

const thoughtRecords: ThoughtRecord[] = [
  {
    id: "sleep-thought-1",
    kind: "thought_record",
    situation: "Lying awake at 1:10 a.m. with a client presentation the next morning.",
    automaticThought: "If I do not fall asleep soon, I will make a mess of the presentation and everyone will notice.",
    emotions: [
      { label: "worry", intensityBefore: 85, intensityAfter: 45 },
      { label: "frustration", intensityBefore: 70, intensityAfter: 40 },
    ],
    evidenceFor: ["I have felt foggy after very short nights.", "The presentation matters to my team."],
    evidenceAgainst: ["I have presented after poor sleep before.", "My notes and preparation do not disappear because I am tired."],
    balancedThought: "I may be tired, but I can use my preparation and handle one imperfect morning.",
    distortions: ["catastrophising", "fortune_telling"],
    createdAt: "2026-07-21T19:15:00Z",
  },
  {
    id: "sleep-thought-2",
    kind: "thought_record",
    situation: "Seeing 2:30 a.m. on the clock after replaying a terse message from my manager.",
    automaticThought: "The message means I have done something wrong, and I will be too tired to fix it tomorrow.",
    emotions: [
      { label: "worry", intensityBefore: 80 },
      { label: "shame", intensityBefore: 45 },
    ],
    evidenceFor: ["The message was brief and did not include praise.", "There is a deadline this week."],
    evidenceAgainst: ["It did not say there was a problem.", "My manager is often brief when moving between meetings.", "I received useful feedback on the last draft."],
    balancedThought: "A brief message is not a verdict. I can ask a clear question tomorrow, whether or not I sleep perfectly tonight.",
    distortions: ["mind_reading", "fortune_telling"],
    createdAt: "2026-07-28T19:20:00Z",
  },
  {
    id: "sleep-thought-3",
    kind: "thought_record",
    situation: "Waking at 4:40 a.m. and thinking about the list of tasks waiting at work.",
    automaticThought: "This proves I am losing control of everything.",
    emotions: [
      { label: "panic", intensityBefore: 75, intensityAfter: 30 },
      { label: "hopelessness", intensityBefore: 55, intensityAfter: 25 },
    ],
    evidenceFor: ["Two tasks have slipped this week.", "I am behind on the project notes."],
    evidenceAgainst: ["The tasks have clear next actions.", "My colleague offered to take one item.", "A hard week is not the same as losing control of everything."],
    balancedThought: "I have a full week, not an impossible one. I can write down the next action and return to resting.",
    distortions: ["all_or_nothing", "magnification"],
    createdAt: "2026-08-04T19:10:00Z",
  },
  {
    id: "sleep-thought-4",
    kind: "thought_record",
    situation: "Putting the phone away before bed and noticing the urge to check tomorrow's meeting time.",
    automaticThought: "If I do not check one more time, I will miss something important.",
    emotions: [{ label: "unease", intensityBefore: 60, intensityAfter: 20 }],
    evidenceFor: ["I once missed an early calendar change."],
    evidenceAgainst: ["The meeting is already on my calendar.", "Checking has not made me feel more prepared; it restarts the workday in my head."],
    balancedThought: "The calendar is set. Leaving it alone is a reasonable way to protect tonight's rest.",
    distortions: ["fortune_telling", "emotional_reasoning"],
    createdAt: "2026-08-11T19:25:00Z",
  },
  {
    id: "sleep-thought-5",
    kind: "thought_record",
    situation: "Sunday evening before three early meetings after a weekend of sleeping later.",
    automaticThought: "I have ruined my week before it starts.",
    emotions: [
      { label: "worry", intensityBefore: 78, intensityAfter: 52 },
      { label: "irritation", intensityBefore: 50, intensityAfter: 35 },
    ],
    evidenceFor: ["My sleep timing shifted this weekend.", "The first meeting starts earlier than usual."],
    evidenceAgainst: ["A shifted weekend does not decide every night this week.", "I can keep the morning simple and adjust gradually."],
    balancedThought: "The week may start awkwardly, but it is not ruined. I can make one useful choice tonight and reassess tomorrow.",
    distortions: ["all_or_nothing", "fortune_telling"],
    createdAt: "2026-08-18T19:30:00Z",
  },
];

const behaviouralExperiments: BehaviouralExperiment[] = [
  {
    id: "sleep-experiment-1",
    kind: "behavioural_experiment",
    prediction: "If I sleep less than six hours, I will be unable to lead the presentation clearly.",
    predictionBelief: 85,
    experiment: "After a short night, use the prepared outline, speak once in the first five minutes, and note what actually happens rather than rating the whole day in advance.",
    outcome: "I slept about five hours, led the presentation, and answered the questions. I was slower after lunch but did not fall apart.",
    whatILearned: "Being tired made the day harder, not impossible. The prediction was much more extreme than the outcome.",
    createdAt: "2026-07-28T19:45:00Z",
  },
  {
    id: "sleep-experiment-2",
    kind: "behavioural_experiment",
    prediction: "If I am awake for more than twenty minutes, staying in bed and forcing sleep is the only way to avoid a terrible tomorrow.",
    predictionBelief: 75,
    experiment: "Leave the clock-covered bed, read a quiet paper book in low light, and return when sleepy without checking the time.",
    outcome: "I read for roughly half an hour, returned to bed, and slept. The next morning was ordinary rather than terrible.",
    whatILearned: "Rest can still be useful when sleep is delayed. Struggling with the clock was adding more pressure.",
    createdAt: "2026-08-04T20:00:00Z",
  },
];

const activityLogs: ActivityLog[] = [
  {
    id: "sleep-activity-1",
    kind: "activity_log",
    activity: "Walked around the block after closing the laptop instead of carrying the unfinished task into bed.",
    dayPart: "evening",
    mastery: 7,
    pleasure: 6,
    createdAt: "2026-07-30T20:10:00Z",
  },
];

const downwardArrows: DownwardArrow[] = [
  {
    id: "sleep-arrow-1",
    kind: "downward_arrow",
    startingThought: "If I am awake at midnight, tomorrow will be a disaster.",
    steps: [
      { question: "What would that mean about tomorrow?", answer: "I would not be sharp enough at work." },
      { question: "And if you were not sharp enough?", answer: "People would see that I cannot keep up." },
      { question: "And if they saw that?", answer: "I would lose the respect I worked hard to earn." },
    ],
    coreBeliefReached: "My place at work depends on performing perfectly every day.",
    createdAt: "2026-07-21T19:40:00Z",
  },
];

const costBenefits: CostBenefit[] = [
  {
    id: "sleep-cost-1",
    kind: "cost_benefit",
    subject: "Checking the clock and work messages during the night",
    costsOfChanging: ["I may feel uncertain for a few minutes.", "I will not get the quick reassurance of seeing the time."],
    benefitsOfChanging: ["Less mental arithmetic about hours left.", "A clearer boundary between work and bed."],
    costsOfStaying: ["Each check restarts worry about the morning.", "The next day begins while I am still in bed."],
    benefitsOfStaying: ["A brief feeling that I am monitoring the situation.", "I can spot an urgent message immediately."],
    createdAt: "2026-08-11T19:50:00Z",
  },
];

export const artefacts: CbtArtefact[] = [
  ...thoughtRecords,
  ...behaviouralExperiments,
  ...activityLogs,
  ...downwardArrows,
  ...costBenefits,
];

export function sessionsForIntervention(id: string): CbtSession[] {
  return sessions.filter((session) => session.interventionId === id);
}

export function artefactsForSession(sessionId: string): CbtArtefact[] {
  const session = sessions.find((candidate) => candidate.id === sessionId);
  if (session === undefined) return [];

  const artefactIds = new Set(session.artefactIds);
  return artefacts.filter((artefact) => artefactIds.has(artefact.id));
}
