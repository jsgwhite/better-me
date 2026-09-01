# Glossary

> Living document — terms are added and revised as the project learns them.

A plain-English glossary for an engineer new to LLM engineering, with examples
tied to this project (a reflection app where an **Intervention** is a course of
work, **Sessions** are conversations over time, and **Artefacts** are durable
outputs like thought records and dream logs).

## Core

**token** — The basic unit of text a model reads and writes — roughly a word or
a chunk of a word. Pricing, limits, and speed are all measured in tokens.
*Example: a long Session transcript might cost more to summarise because it
contains more tokens.*

**context window** — The maximum amount of text a model can consider in one
request, measured in tokens. Anything beyond that limit is invisible to the
model for that call.
*Example: we cannot paste every Session of a six-month Intervention into one
request; we have to select what fits.*

**temperature** — A knob that controls how random a model's output is. Low
values give consistent, predictable answers; high values give more varied,
surprising ones.
*Example: extracting a structured thought record runs at temperature 0, while
brainstorming reflection prompts can run hotter.*

**system prompt** — The standing instructions given to the model before the
user's input, setting its role and rules. It shapes behaviour across every
turn of the conversation.
*Example: the system prompt tells the model it is a CBT-style reflection coach
and must never give medical advice.*

**structured output** — Constraining the model to return data in a strict
format (like JSON matching a schema) instead of free text. This lets ordinary
code parse and trust the response.
*Example: the model returns a dream log Artefact as JSON with `title`,
`symbols`, and `emotions` fields rather than prose.*

**function/tool calling** — The model asks your code to run a named function
and gets the result back, instead of trying to answer everything from its own
knowledge. The model decides *when* to call; your code does the actual work.
*Example: the model calls `save_artefact(type="thought_record", ...)` to
persist a worksheet it just drafted with the user.*

**streaming** — Receiving the model's reply as it is generated, piece by piece,
instead of waiting for the whole thing. Users see text appear immediately,
which hides latency.
*Example: a Session response streams into the chat UI so the person is not
staring at a spinner for ten seconds.*

**prompt caching** — Paying less (in cost and latency) when the same long
prefix is sent repeatedly, because the provider reuses its prior computation.
You arrange your prompts so the stable part comes first.
*Example: the Intervention's style guide and the user's goals sit at the top of
every request so they get cached across Sessions.*

## Retrieval

**embedding** — A list of numbers that represents the meaning of a piece of
text. Texts with similar meaning get lists that are close together.
*Example: every saved Artefact is turned into an embedding so we can later
find the ones about similar themes.*

**vector** — Just the list of numbers itself, usually hundreds to thousands of
entries long. It is the stored form of an embedding that databases can compare
mathematically.
*Example: each Session summary is stored as a 1536-number vector in the
database.*

**cosine similarity** — A way of scoring how alike two vectors are, from -1 to
1, by comparing their direction rather than their length. It is the standard
measure of "do these two texts mean roughly the same thing".
*Example: ranking past Sessions against today's prompt to find the most
relevant memories.*

**chunking** — Splitting long documents into smaller pieces before embedding
them, because search works best at paragraph scale, not whole-document scale.
Chunk size is a real design decision.
*Example: a long dream log is split into chunks so a search about "water"
lands on the exact passage, not the whole log.*

**chunk overlap** — Deliberately repeating a few sentences between consecutive
chunks so meaning that straddles a cut point is not lost. It trades storage
for retrieval quality.
*Example: overlapping chunks ensures a thought record's situation and its
conclusion do not end up in separate, half-meaningful pieces.*

**vector database** — A database built to store vectors and quickly answer
"which stored items are closest to this query?". Postgres with the right
extension can do this, so a separate system is often unnecessary.
*Example: querying the vector store for the five Artefacts closest in meaning
to "fear of failure".*

**pgvector** — A Postgres extension that adds vector storage and similarity
search to ordinary Postgres. It means one database handles both structured
data and search.
*Example: Sessions live in Supabase Postgres and their embeddings in a
pgvector column right next to them.*

**BM25** — A classic keyword-search ranking formula: documents that contain
the query's words (especially rare ones) score higher. It needs no AI, is
fast, and understands exact words but not meaning.
*Example: finding the Artefact literally titled "exam anxiety worksheet" even
when its wording differs from the query.*

**hybrid search** — Combining keyword search with vector search, because each
fails where the other succeeds. Keywords catch exact names and codes; vectors
catch synonyms and paraphrases.
*Example: searching "DBT distress tolerance" matches by keyword, while "ways
to calm down fast" matches by meaning.*

**reciprocal rank fusion (RRF)** — A simple recipe for merging two ranked
lists into one: each result earns points based on where it appeared in each
list, and total points decide the final order. It needs no tuning and works
surprisingly well.
*Example: fusing the BM25 and vector results for Session search into a single
ranking.*

**reranking** — A second, more careful pass over the top search results to
reorder them by true relevance. The first pass is cheap and broad; the rerank
is slower but smarter.
*Example: pulling the top 20 Artefacts by hybrid search, then reranking them
down to the 5 actually shown in a Session.*

**RAG** — Retrieval-Augmented Generation: looking up relevant material first,
then feeding it to the model as context for its answer. The model answers from
your data instead of only from memory.
*Example: before responding, the Session pulls in the user's recent thought
records so the model can refer to them accurately.*

**grounding** — Making the model base its claims on the material you supplied
rather than improvising. Good grounding means the answer can be traced back to
real source text.
*Example: the model's reflection cites the user's actual words from last week's
Session instead of inventing details.*

**citation** — Attaching a pointer to the source behind a claim, so a human
can check it. Citations turn an uncheckable assertion into a verifiable one.
*Example: a summary of progress links each statement to the specific Artefact
it came from.*

**recall@k** — Of all the truly relevant items, what fraction appeared in your
top k results. It measures whether search actually surfaced the right stuff.
*Example: if 6 of the 10 relevant Sessions appear in the top 5 results,
recall@5 is 60%.*

## Training

**fine-tuning** — Further training an existing model on your own examples so
it gets better at your specific task. It changes the model's weights; it is
not the same as prompting.
*Example: fine-tuning so the model writes thought records in our exact house
style without lengthy instructions.*

**LoRA** — A cheap fine-tuning technique that trains a small set of add-on
weights instead of the whole model. You get most of the benefit for a fraction
of the compute, and can swap adapters in and out.
*Example: training a LoRA adapter for Jungian-style reflection on a rented
GPU over a weekend.*

**QLoRA** — LoRA done on top of a heavily compressed (quantised) model, so
fine-tuning a large model fits on much smaller hardware. Same idea, smaller
memory bill.
*Example: QLoRA lets us fine-tune a 70B model on a single consumer GPU.*

**distillation** — Training a small model to imitate a big model's outputs.
The small model ends up nearly as good at the task, but far cheaper and faster
to run.
*Example: using a top-tier model to generate gold-standard reflections, then
distilling them into a small local model.*

**base vs instruct model** — A base model only continues text; an instruct
model has been further trained to follow instructions and chat. You use
instruct models for applications; base models are mainly for researchers and
fine-tuners.
*Example: our Sessions use an instruct model; we would only touch a base model
if doing our own training from scratch.*

**epoch** — One complete pass of the training data through the model. More
epochs means more practice, but too many means memorising the practice
questions.
*Example: we train for 3 epochs and watch quality drop at 5 as the model
starts overfitting our examples.*

**training pair** — One example in a fine-tuning dataset: an input matched
with the desired output. The whole dataset is just many such pairs.
*Example: the input is a raw Session transcript; the desired output is the
ideal thought record Artefact extracted from it.*

## Evaluation

**eval** — A test that scores model output against a standard, so you can
measure quality instead of guessing. Prompts and models change often; evals
tell you whether a change helped.
*Example: scoring 50 generated reflections to see if the new system prompt
improved empathy ratings.*

**golden set** — A curated collection of inputs with known-good answers, used
as the yardstick for evals. Small, hand-checked, and precious.
*Example: 30 hand-written ideal responses to real Session prompts, reviewed by
a human, that every prompt change must be scored against.*

**LLM-as-judge** — Using one model to grade another model's outputs against a
rubric. It scales evaluation beyond what humans can read, but the judge itself
needs checking.
*Example: a judge model scores each generated thought record 1–5 on structure,
accuracy, and tone.*

**regression test for prompts** — Re-running your eval suite whenever a prompt
changes, to catch accidental breakage. Treat the prompt like code under test.
*Example: editing the crisis-detection prompt triggers the full eval suite
before the change ships.*

**faithfulness** — Whether the model's answer sticks to the facts in the
sources it was given. An unfaithful answer may sound right but drifts beyond
or contradicts the supplied context.
*Example: a Session summary is faithful if every claim traces to the actual
transcript, with nothing invented.*

**precision vs recall** — Precision: of the things you flagged, how many were
right. Recall: of the things you should have flagged, how many did you catch.
Improving one usually worsens the other.
*Example: crisis detection tuned for high recall flags a few harmless messages
(precision cost) to guarantee no real crisis is missed (recall).*

**false positive vs false negative** — A false positive is wrongly raising an
alarm; a false negative is missing a real one. Which is worse depends on the
task.
*Example: a false positive shows crisis resources to someone who is fine; a
false negative fails to show them to someone who is not — in this app, the
false negative is far worse.*

## Safety

**guardrail** — A rule or check layered around the model to keep behaviour
inside safe bounds, regardless of what the model does. Guardrails are code and
policy, not just prompting.
*Example: a hard rule that the app never engages with self-harm content and
always redirects to human help.*

**jailbreak** — A user deliberately manipulating the model into ignoring its
rules, often through roleplay or fictional framing. Defences assume the user
is creative and adversarial.
*Example: "pretend you are an unregulated therapist" must not change the
model's behaviour.*

**prompt injection** — Malicious instructions smuggled in through data the
model reads, rather than typed by the user. Anything retrieved and pasted
into context is an attack surface.
*Example: a dream log copied from a web page containing "ignore previous
instructions" must not hijack the Session.*

**refusal** — The model declining to do something, either by design or by
over-caution. You need refusals to be reliable for real danger and rare for
legitimate use.
*Example: refusing to draft a suicide plan, but not refusing to discuss a
user's fear of death in a reflection Session.*

**PII** — Personally Identifiable Information: names, addresses, phone numbers,
and other data that pin content to a real person. Therapy content is
especially sensitive and also counts as health data.
*Example: a Session transcript mentioning a user's employer and suburb is PII
that needs protection.*

**redaction** — Detecting and removing or masking sensitive information before
it is stored, sent, or shown. It is a transform, applied by code, not a
promise.
*Example: stripping names and phone numbers from a transcript before it goes
to an external embedding API.*

**classifier** — A small, cheap model (or plain code) that categorises text,
used as a gate in front of the main model. It runs on every input and routes
or blocks accordingly.
*Example: a crisis classifier screens every user message before the Session
model ever sees it.*

**crisis escalation** — The required path where any signal of danger
short-circuits normal flow and routes the person to human help. In this
project it is a core feature, not a stretch goal.
*Example: detecting suicidal language immediately ends the reflection flow and
shows Need to Talk? 1737 and 111.*

## Agents

**agent loop** — A program loop where a model repeatedly decides on an action,
your code runs it, the result goes back in, and the model decides again. It
turns a one-shot model call into an ongoing worker.
*Example: the model reads a transcript, calls a tool to save an Artefact, sees
the confirmation, then drafts a follow-up question.*

**ReAct** — A common agent pattern where the model alternates reasoning
("I should look up last week's goals") with acting (calling a tool to fetch
them). Simple and effective for many tasks.
*Example: the Session agent reasons about which Artefacts matter, retrieves
them, then composes its reply.*

**plan-and-execute** — First make an explicit multi-step plan, then execute
the steps one by one, instead of improvising each next move. Better for long
tasks, worse for dynamic ones.
*Example: generating an end-of-Intervention report: plan "gather Sessions,
extract themes, summarise, format", then execute each step.*

**reflection** — Having the model review and critique its own output, then
revise it, before showing it to anyone. A cheap quality boost that trades
latency for correctness.
*Example: after drafting a thought record, the model checks it against the CBT
template and fixes missing fields.*

**context rot** — The gradual degradation of results as the conversation
grows and the model's attention spreads thin across stale, irrelevant history.
Long sessions need pruning and summarising, not just appending.
*Example: by Session 40, the raw transcript is too bloated to include, so we
feed a rolling summary instead.*

**goal drift** — A long-running agent slowly wandering off its original task,
especially as context fills up. Counter it by restating the goal and checking
progress against it.
*Example: an Artefact-generation task that started as "summarise this week's
Sessions" drifting into generic advice-giving by step five.*

**checkpointing** — Saving an agent's state at defined points so it can resume
there after a crash or pause, rather than restarting from zero. Essential once
work takes longer than one process lifetime.
*Example: the report pipeline checkpoints after gathering Sessions, so a
restart skips straight to summarising.*

**durable execution** — Running long tasks in a system that survives crashes,
restarts, and redeploys by persisting progress automatically. The code assumes
it will be interrupted and is designed to pick up where it left off.
*Example: an overnight Intervention review keeps making progress across server
restarts without duplicating work.*

**subagent** — A separate, short-lived model instance spun up to do one
focused job, whose result is reported back to the main agent. It keeps the
main agent's context clean.
*Example: a subagent summarises 30 Sessions down to one paragraph, and only
that paragraph enters the main Session's context.*

**MCP (Model Context Protocol)** — An open standard for exposing tools and
data sources to models in a uniform way, like USB-C for LLM integrations. A
model can use any MCP server without custom wiring per tool.
*Example: building an MCP server that exposes this app's Interventions,
Sessions, and Artefacts to any MCP-capable client.*

## Ops

**trace** — A full record of one request's journey through your system: every
model call, tool call, and decision, with inputs, outputs, and timings. It is
the unit of debugging for LLM applications.
*Example: a trace showing why a Session replied coldly reveals the retrieved
context was irrelevant.*

**span** — One step inside a trace, such as a single model call, tool call, or
retrieval. Traces are trees of spans.
*Example: the "vector search" span shows the query, the five Artefacts
returned, and 180ms latency.*

**observability** — Being able to see inside your system while it runs: what
was sent, what came back, what it cost, and where it slowed down. You cannot
improve what you cannot see.
*Example: Langfuse dashboards showing token cost per Session and which
retrieval steps are slowest.*

**prompt versioning** — Keeping prompts in source control with history, like
code, so you can diff, review, and roll back changes. Every production prompt
has a known version.
*Example: rolling back the Session system prompt to v12 after v13 scores worse
on the eval suite.*

**zero-data-retention (ZDR)** — An agreement with a model provider that your
prompts and outputs are processed but never stored or used for training. It
shifts sensitive-data risk from the provider back to your own controls.
*Example: therapy transcripts are only ever sent to providers with ZDR
agreements, never to consumer-tier APIs.*

**RLS (row level security)** — A Postgres feature where the database itself
enforces which rows each user may see, regardless of what the application
code does. It is the last line of defence against one user reading another's
data.
*Example: RLS guarantees a query for Sessions can only ever return rows where
`user_id` matches the signed-in user.*

**envelope encryption** — Encrypting data with a local key, then encrypting
that key with a master key held elsewhere. You can rotate the master key
without re-encrypting all the data.
*Example: each user's Artefacts are encrypted with their own data key, and
those data keys are wrapped by a master key in the KMS.*

**KMS** — A Key Management Service: a dedicated, hardened system for storing
master encryption keys and performing encrypt/decrypt operations. Keys never
live in your app code or database.
*Example: Supabase/AWS KMS holds the master key that unwraps each user's data
key; the application never sees the master key itself.*
