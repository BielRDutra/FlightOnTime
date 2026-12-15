/**
 * Requisições HTTP com JSON.
 */

export async function getJson(url, options = {}) {
  const response = await fetch(url, options);
  return response.json();
}

/** Como ``getJson``, mas só aceita respostas 2xx (usado nas APIs externas). */
export async function getJsonIfOk(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status} em ${url}`);
  return response.json();
}

export async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return response.json();
}
