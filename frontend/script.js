const form = document.querySelector("#ask-form");
const question = document.querySelector("#question");
const sendButton = document.querySelector("#send");
const result = document.querySelector("#result");
const resultTitle = document.querySelector("#result-title");
const resultText = document.querySelector("#result-text");

const ANSWER_LANG = {
  English: "en",
  Hindi: "hi",
  Marathi: "mr",
  Gujarati: "gu",
};

const UNAVAILABLE =
  "Sakhi cannot answer right now. Gemma is temporarily unavailable. Please try again in a little while.";

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = question.value.trim();
  const language = new FormData(form).get("language");
  const mode = new FormData(form).get("mode");

  if (!mode) {
    showResult("Choose one", "Please choose Crop Help, Pest Help, or Market Help.", "is-error");
    return;
  }

  if (!message) {
    question.setAttribute("aria-invalid", "true");
    showResult("Your question", "Please type your question for Sakhi.", "is-error");
    question.focus();
    return;
  }

  question.removeAttribute("aria-invalid");
  setBusy(true);
  showResult("Please wait", "Sakhi is thinking.", "is-waiting");

  try {
    const response = await fetch("/api/sakhi", {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ message, language, mode }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    const answer = data && typeof data.answer === "string" ? data.answer.trim() : "";
    if (!response.ok || !answer) {
      showResult("Try again", UNAVAILABLE, "is-error");
      return;
    }

    resultText.lang = ANSWER_LANG[language] || "en";
    showResult("Sakhi says", answer, "is-answer");
  } catch {
    showResult("Try again", UNAVAILABLE, "is-error");
  } finally {
    setBusy(false);
  }
});

function setBusy(busy) {
  sendButton.disabled = busy;
  question.disabled = busy;
  sendButton.textContent = busy ? "Sending…" : "Send";
  form.setAttribute("aria-busy", busy ? "true" : "false");
}

function showResult(title, text, kind) {
  result.hidden = false;
  result.className = `result ${kind}`;
  resultTitle.textContent = title;
  resultText.textContent = text;
  if (kind !== "is-answer") {
    resultText.lang = "en";
  }
  result.scrollIntoView({ block: "nearest" });
}
