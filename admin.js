/* ============================================================
   Admin page — admin.html
   ------------------------------------------------------------
   Reads every profile + every answer and lays them out as a
   spreadsheet-style table, with a CSV export for Excel.
   Only users with role = 'admin' get past the first check
   (the same check is enforced by Row Level Security).
   ============================================================ */

const panel = document.getElementById("admin-panel");
const denied = document.getElementById("access-denied");
const message = document.getElementById("admin-message");
const table = document.getElementById("results");
const count = document.getElementById("result-count");
const downloadBtn = document.getElementById("download-csv");
const logoutBtn = document.getElementById("logout-btn");

let csvRows = [];

init();

async function init() {
  const user = await requireUser();                 // redirects if signed out
  if (!user) return;

  if (!(await isAdmin())) {
    denied.hidden = false;
    return;
  }

  const [profilesRes, questionsRes, responsesRes] = await Promise.all([
    supabaseClient.from("profiles").select("id, name, college").order("name", { ascending: true }),
    supabaseClient.from("questions").select("id, position, prompt").order("position", { ascending: true }),
    supabaseClient.from("responses").select("user_id, question_id, answer, submitted_at"),
  ]);

  const loadError =
    profilesRes.error || questionsRes.error || responsesRes.error;
  if (loadError) {
    showMessage(message, "Could not load the results: " + loadError.message);
    return;
  }

  panel.hidden = false;
  render(profilesRes.data || [], questionsRes.data || [], responsesRes.data || []);
}


function render(profiles, questions, responses) {
  // Group the answers by user.
  const byUser = new Map();
  for (const r of responses) {
    let entry = byUser.get(r.user_id);
    if (!entry) {
      entry = { answers: new Map(), last: "" };
      byUser.set(r.user_id, entry);
    }
    entry.answers.set(r.question_id, r.answer);
    if (r.submitted_at > entry.last) entry.last = r.submitted_at;
  }

  const headers = [
    "Name",
    "College",
    ...questions.map((q) => q.position + ". " + q.prompt),
    "Last submitted",
  ];

  // --- header ---
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((text) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = text;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  // --- body ---
  const tbody = document.createElement("tbody");

  for (const p of profiles) {
    const entry = byUser.get(p.id) || { answers: new Map(), last: "" };
    const cells = [
      p.name,
      p.college,
      ...questions.map((q) => entry.answers.get(q.id) || ""),
      formatDate(entry.last),
    ];

    const tr = document.createElement("tr");
    cells.forEach((text) => {
      const td = document.createElement("td");
      td.textContent = text;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }

  table.appendChild(tbody);

  const answered = profiles.filter((p) => byUser.has(p.id)).length;
  count.textContent = profiles.length + " people · " + answered + " answered";

  // Keep the same data in the shape the CSV button expects.
  csvRows = [headers];
  for (const p of profiles) {
    const entry = byUser.get(p.id) || { answers: new Map(), last: "" };
    csvRows.push([
      p.name,
      p.college,
      ...questions.map((q) => entry.answers.get(q.id) || ""),
      formatDate(entry.last),
    ]);
  }
}


function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d)) return value;
  // "2026-12-01 12:45:00" — readable, and Excel parses it cleanly.
  return d.toISOString().replace("T", " ").slice(0, 19);
}


function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}

downloadBtn.addEventListener("click", () => {
  if (csvRows.length === 0) return;

  const csv = csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  // The  BOM makes Excel open the file as UTF-8.
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "survey-results.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
});

logoutBtn.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  window.location.href = "index.html";
});
