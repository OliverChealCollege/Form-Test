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
const questionCount = document.getElementById("question-count");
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

  // Load the questions. `validation` only exists once schema.sql has been
  // re-run, so if the column isn't there yet fall back to the old column list
  // and the page still works (just without the extra rules).
  let data, error;
  ({ data, error } = await supabaseClient
    .from("questions")
    .select("id, position, prompt, kind, options, validation, required")
    .order("position", { ascending: true }));

  if (error && /validation/i.test(error.message || "")) {
    ({ data, error } = await supabaseClient
      .from("questions")
      .select("id, position, prompt, kind, options, required")
      .order("position", { ascending: true }));
    (data || []).forEach((q) => { q.validation = null; });
  }

  if (error) {
    showMessage(message, "Could not load the questions: " + error.message);
    return;
  }
  questions = data || [];
  questionCount.textContent = questions.length + " questions";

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
  else if (q.kind === "number") fieldset.appendChild(makeNumberInput(q));
  else if (q.kind === "date") fieldset.appendChild(makeDateInput(q));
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

function makeNumberInput(q) {
  const input = document.createElement("input");
  input.type = "number";
  input.name = qName(q);
  input.id = qName(q);
  input.autocomplete = "off";
  if (q.validation === "age") {
    input.min = "1";
    input.max = "100";
    input.step = "1";
  }
  return input;
}

function makeDateInput(q) {
  const input = document.createElement("input");
  input.type = "date";
  input.name = qName(q);
  input.id = qName(q);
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
  const field = fieldset.querySelector(
    "input[type='text'], input[type='number'], input[type='date'], textarea"
  );
  if (field) {
    field.value = answer;
    return;
  }
  const radio = fieldset.querySelector('input[type="radio"][value="' + cssEscape(answer) + '"]');
  if (radio) radio.checked = true;
}


/* ---------- reading + validation ---------- */

function readAnswer(fieldset, q) {
  const field = fieldset.querySelector(
    "input[type='text'], input[type='number'], input[type='date'], textarea"
  );
  if (field) return field.value.trim();
  const checked = fieldset.querySelector('input[type="radio"]:checked');
  return checked ? checked.value : "";
}

function fieldsetFor(q) {
  return questionsContainer.querySelector('[data-question-id="' + q.id + '"]');
}

/* 000 followed by exactly 5 digits — 8 characters, nothing more. */
const STUDENT_ID_PATTERN = /^0{3}\d{5}$/;

/* Return an error message for this answer, or "" if it's acceptable. */
function validateAnswer(q, value) {
  switch (q.validation) {
    case "age": {
      if (!/^\d+$/.test(value)) return "Age must be a whole number.";
      const age = Number(value);
      if (age < 1 || age > 100) return "Age must be between 1 and 100.";
      return "";
    }
    case "dob": {
      const dob = new Date(value + "T00:00:00");
      if (isNaN(dob)) return "Please enter a valid date.";
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (dob > today) return "Date of birth can't be in the future.";
      return "";
    }
    case "student_id":
      if (!STUDENT_ID_PATTERN.test(value)) {
        return "Student ID must be 000 followed by exactly 5 digits, e.g. 00012345.";
      }
      return "";
    default:
      return "";
  }
}

/* How old someone born on `value` (YYYY-MM-DD) is today. */
function ageFromDob(value) {
  const dob = new Date(value + "T00:00:00");
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const month = today.getMonth() - dob.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(message);

  // Read every answer once.
  const values = new Map();
  for (const q of questions) values.set(q.id, readAnswer(fieldsetFor(q), q));

  const errors = new Map();          // question id -> message

  // Rules that apply to a single answer.
  for (const q of questions) {
    const value = values.get(q.id);
    if (q.required && !value) {
      errors.set(q.id, "Please answer this question.");
    } else if (value) {
      const problem = validateAnswer(q, value);
      if (problem) errors.set(q.id, problem);
    }
  }

  // Cross-question rule: the age has to agree with the date of birth.
  const ageQ = questions.find((q) => q.validation === "age");
  const dobQ = questions.find((q) => q.validation === "dob");
  if (ageQ && dobQ && !errors.has(ageQ.id) && !errors.has(dobQ.id)) {
    const age = Number(values.get(ageQ.id));
    const expected = ageFromDob(values.get(dobQ.id));
    if (age !== expected) {
      const text = "Those don't match — that date of birth makes you " + expected + ", not " + age + ".";
      errors.set(ageQ.id, text);
      errors.set(dobQ.id, text);
    }
  }

  // Highlight everything that failed, and report the first problem.
  let first = null;
  for (const q of questions) {
    const fieldset = fieldsetFor(q);
    const problem = errors.get(q.id);
    fieldset.classList.toggle("invalid", Boolean(problem));
    if (problem && !first) first = { fieldset, problem };
  }

  if (first) {
    showMessage(message, first.problem);
    first.fieldset.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  const rows = questions
    .filter((q) => values.get(q.id) && !errors.has(q.id))
    .map((q) => ({ user_id: currentUser.id, question_id: q.id, answer: values.get(q.id) }));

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
