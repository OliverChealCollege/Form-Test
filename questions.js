/* ============================================================
   Questions page — questions.html
   ------------------------------------------------------------
   The questions themselves live in the `questions` table, so
   this file just draws whatever it finds and saves the answers
   into `responses`.
   ============================================================ */

const questionsContainer = document.getElementById("questions");
const form = document.getElementById("survey-form");
const message = document.getElementById("survey-message");
const nameSpan = document.getElementById("user-name");
const adminLink = document.getElementById("admin-link");
const logoutBtn = document.getElementById("logout-btn");

let questions = [];
let currentUser = null;

init();

async function init() {
  currentUser = await requireUser();          // redirects to index.html if signed out
  if (!currentUser) return;

  if (await isAdmin()) adminLink.hidden = false;

  // Greet the user by name (the profiles row is made by the sign-up trigger).
  const { data: profile } = await supabaseClient
    .from("profiles")
    .select("name, college")
    .eq("id", currentUser.id)
    .maybeSingle();
  if (profile && profile.name) nameSpan.textContent = ", " + profile.name;

  // Load the questions.
  const { data, error } = await supabaseClient
    .from("questions")
    .select("id, position, prompt, kind, options, required")
    .order("position", { ascending: true });

  if (error) {
    showMessage(message, "Could not load the questions: " + error.message);
    return;
  }
  questions = data || [];

  if (questions.length === 0) {
    showMessage(message, "No questions yet — run supabase/schema.sql in the Supabase SQL editor.", "info");
    return;
  }

  // Load this user's saved answers so the form opens pre-filled.
  const { data: existing } = await supabaseClient
    .from("responses")
    .select("question_id, answer")
    .eq("user_id", currentUser.id);
  const answers = new Map((existing || []).map((r) => [r.question_id, r.answer]));

  questions.forEach((q) => renderQuestion(q, answers.get(q.id)));
}


/* ---------- drawing ---------- */

function qName(q) {
  return "q-" + q.id;
}

function cssEscape(value) {
  return window.CSS && CSS.escape ? CSS.escape(value) : String(value).replace(/"/g, '\\"');
}

function renderQuestion(q, existingAnswer) {
  const fieldset = document.createElement("fieldset");
  fieldset.className = "question";
  fieldset.dataset.questionId = q.id;

  const legend = document.createElement("legend");
  legend.textContent = q.position + ". " + q.prompt + (q.required ? "" : " (optional)");
  fieldset.appendChild(legend);

  if (q.kind === "short_text") fieldset.appendChild(makeTextInput(q));
  else if (q.kind === "long_text") fieldset.appendChild(makeTextarea(q));
  else if (q.kind === "choice") fieldset.appendChild(makeRadioGroup(q, q.options || []));
  else if (q.kind === "rating") fieldset.appendChild(makeRadioGroup(q, ["1", "2", "3", "4", "5"]));
  else if (q.kind === "yes_no") fieldset.appendChild(makeRadioGroup(q, ["Yes", "No"]));

  if (existingAnswer != null) prefill(fieldset, q, existingAnswer);

  questionsContainer.appendChild(fieldset);
}

function makeTextInput(q) {
  const input = document.createElement("input");
  input.type = "text";
  input.name = qName(q);
  input.id = qName(q);
  input.autocomplete = "off";
  return input;
}

function makeTextarea(q) {
  const textarea = document.createElement("textarea");
  textarea.name = qName(q);
  textarea.id = qName(q);
  textarea.rows = 4;
  return textarea;
}

function makeRadioGroup(q, values) {
  const group = document.createElement("div");
  group.className = "radio-group" + (q.kind === "rating" ? " rating" : "");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", q.prompt);

  values.forEach((value) => {
    const label = document.createElement("label");
    label.className = "radio";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = qName(q);
    input.value = value;

    label.appendChild(input);
    label.appendChild(document.createTextNode(value));
    group.appendChild(label);
  });

  return group;
}

function prefill(fieldset, q, answer) {
  if (q.kind === "short_text" || q.kind === "long_text") {
    const field = fieldset.querySelector("input, textarea");
    if (field) field.value = answer;
    return;
  }
  const radio = fieldset.querySelector('input[type="radio"][value="' + cssEscape(answer) + '"]');
  if (radio) radio.checked = true;
}


/* ---------- reading + saving ---------- */

function readAnswer(fieldset, q) {
  if (q.kind === "short_text" || q.kind === "long_text") {
    const field = fieldset.querySelector("input, textarea");
    return field ? field.value.trim() : "";
  }
  const checked = fieldset.querySelector('input[type="radio"]:checked');
  return checked ? checked.value : "";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(message);

  const rows = [];
  let firstInvalid = null;

  for (const q of questions) {
    const fieldset = questionsContainer.querySelector('[data-question-id="' + q.id + '"]');
    const value = readAnswer(fieldset, q);
    fieldset.classList.remove("invalid");

    if (q.required && !value) {
      fieldset.classList.add("invalid");
      if (!firstInvalid) firstInvalid = fieldset;
      continue;
    }
    if (value) {
      rows.push({ user_id: currentUser.id, question_id: q.id, answer: value });
    }
  }

  if (firstInvalid) {
    showMessage(message, "Please answer all of the required questions.");
    firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  if (rows.length === 0) {
    showMessage(message, "Nothing to save yet — please answer a question first.");
    return;
  }

  // unique (user_id, question_id) + onConflict = re-submitting updates the answer.
  const { error } = await supabaseClient
    .from("responses")
    .upsert(rows, { onConflict: "user_id,question_id" });

  if (error) {
    showMessage(message, "Could not save your answers: " + error.message);
    return;
  }

  showMessage(message, "Thanks! Your answers have been saved.", "success");
});


/* ---------- log out ---------- */

logoutBtn.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  window.location.href = "index.html";
});
