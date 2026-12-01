/* Login page — index.html */

const form = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const message = document.getElementById("login-message");

/* If you're already signed in, skip the form. */
(async function alreadySignedIn() {
  const user = await getUser();
  if (user) window.location.href = "questions.html";
})();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideMessage(message);

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    showMessage(message, "Please enter both your email and password.");
    (!email ? emailInput : passwordInput).focus();
    return;
  }

  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });

  if (error) {
    // Deliberately vague: don't reveal whether the email exists.
    showMessage(message, "Invalid email or password. Please try again.");
    passwordInput.value = "";
    passwordInput.focus();
    return;
  }

  window.location.href = "questions.html";
});
