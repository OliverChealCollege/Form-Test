/* Sign-up page — signup.html */

const form = document.getElementById("signup-form");
const nameInput = document.getElementById("name");
const collegeInput = document.getElementById("college");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const message = document.getElementById("signup-message");

/* If you're already signed in, skip the form. */
(async function alreadySignedIn() {
  const user = await getUser();
  if (user) window.location.href = "questions.html";
})();


/* --- password rules ---------------------------------------------
   The login page promises: 12 chars, 2 special, 4 numbers.
   Check the same rules here so the two pages agree.
   -------------------------------------------------------------- */
function passwordProblems(password) {
  const problems = [];
  if (password.length < 12) problems.push("length");
  if ((password.match(/[^A-Za-z0-9]/g) || []).length < 2) problems.push("special");
  if ((password.match(/[0-9]/g) || []).length < 4) problems.push("number");
  return problems;
}

function refreshPasswordRules() {
  const remaining = new Set(passwordProblems(passwordInput.value));
  document.querySelectorAll(".password-requirements li").forEach((li) => {
    li.classList.toggle("met", !remaining.has(li.dataset.rule));
  });
  return remaining;
}

passwordInput.addEventListener("input", refreshPasswordRules);


form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(message);

  const name = nameInput.value.trim();
  const college = collegeInput.value.trim();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!name || !college || !email || !password) {
    showMessage(message, "Please fill in every field.");
    return;
  }

  const remaining = refreshPasswordRules();
  if (remaining.size > 0) {
    showMessage(message, "Your password does not meet all of the requirements yet.");
    passwordInput.focus();
    return;
  }

  // signUp() creates the auth user. The handle_new_user trigger in
  // schema.sql then copies name + college into the profiles table.
  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: { data: { name, college } },
  });

  if (error) {
    showMessage(message, error.message);
    return;
  }

  if (data.session) {
    // Email confirmation is switched off in Supabase — go straight in.
    window.location.href = "questions.html";
  } else {
    // Confirmation email required: tell them where to look.
    showMessage(
      message,
      "Account created. Check your inbox to confirm your email, then log in.",
      "info"
    );
  }
});
