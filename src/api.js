/** Chamada às funções da pasta /api. Lança erro com a mensagem do servidor. */
export async function api(path, { method, body, form } = {}) {
  const verb = method || (body !== undefined || form ? "POST" : "GET");
  const options = { method: verb, credentials: "same-origin", headers: {} };
  if (verb !== "GET") options.headers["X-App"] = "1";
  if (form) options.body = form;
  else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw Object.assign(new Error("Sem conexão. Confira a internet e tente de novo."), { status: 0 });
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const error = new Error(data.error || `Erro no servidor (código ${response.status}).`);
    error.status = response.status;
    error.code = data.code;
    error.fields = data.fields || (data.field ? { [data.field]: data.error } : undefined);
    throw error;
  }
  return data;
}
