#!/usr/bin/env node
// Zero-dependency Gmail SMTPS (TLS port 465) sender for Pomodoro-Box (ID 10 / YC7).
// Uses only Node.js built-in `tls` module so no external npm/Node-RED palette package is required.
//
// Usage:
//   - Programmatic: const { sendGmailSmtp, buildMimeMessage } = require("./gmail_smtp");
//   - CLI (from Node-RED exec node): node nodered/gmail_smtp.js <base64_json_payload>
//     or pipe JSON {"to", "subject", "html", "text"} on stdin.
//   Env vars required: GMAIL_USER, GMAIL_APP_PASSWORD (16-char Google App Password).
// Owner: duong

const tls = require("node:tls");

function encodeHeaderUtf8(str) {
  return `=?UTF-8?B?${Buffer.from(String(str || ""), "utf8").toString("base64")}?=`;
}

function wrapBase64(b64) {
  return b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

/** Build a multipart/alternative UTF-8 MIME message for Gmail SMTP. */
function buildMimeMessage({ from, to, subject, text, html, date = new Date() }) {
  const boundary = `pomodoro_box_${Date.now().toString(16)}`;
  const textBody = wrapBase64(Buffer.from(String(text || ""), "utf8").toString("base64"));
  const htmlBody = wrapBase64(Buffer.from(String(html || ""), "utf8").toString("base64"));

  const lines = [
    `From: Pomodoro Box <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodeHeaderUtf8(subject)}`,
    `Date: ${date.toUTCString()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    textBody,
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    htmlBody,
    "",
    `--${boundary}--`,
    "",
  ];
  return lines.join("\r\n");
}

/** Escape leading dots per RFC 5321 dot-stuffing. */
function dotStuff(data) {
  return data.replace(/(^|\r\n)\./g, "$1..");
}

/** Send an email over Gmail SMTPS (smtp.gmail.com:465) using AUTH LOGIN. */
function sendGmailSmtp({
  user = process.env.GMAIL_USER,
  pass = process.env.GMAIL_APP_PASSWORD,
  to = process.env.WEEKLY_REPORT_TO,
  subject,
  text,
  html,
  host = "smtp.gmail.com",
  port = 465,
  timeoutMs = 15000,
}) {
  return new Promise((resolve, reject) => {
    const cleanUser = String(user || "").trim();
    const cleanPass = String(pass || "").replace(/\s+/g, "");
    const cleanTo = String(to || "").trim();

    if (!cleanUser || !cleanPass) {
      return reject(new Error("Missing GMAIL_USER or GMAIL_APP_PASSWORD"));
    }
    if (!cleanTo || !cleanTo.includes("@")) {
      return reject(new Error("Invalid recipient email address"));
    }

    const mime = dotStuff(
      buildMimeMessage({ from: cleanUser, to: cleanTo, subject, text, html })
    );

    const steps = [
      { expect: 220, cmd: "EHLO pomodoro-box.local" },
      { expect: 250, cmd: "AUTH LOGIN" },
      { expect: 334, cmd: Buffer.from(cleanUser, "utf8").toString("base64") },
      { expect: 334, cmd: Buffer.from(cleanPass, "utf8").toString("base64") },
      { expect: 235, cmd: `MAIL FROM:<${cleanUser}>` },
      { expect: 250, cmd: `RCPT TO:<${cleanTo}>` },
      { expect: 250, cmd: "DATA" },
      { expect: 354, cmd: `${mime}\r\n.` },
      { expect: 250, cmd: "QUIT" },
    ];

    let stepIdx = 0;
    let buffer = "";
    let settled = false;

    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(res);
    };

    const socket = tls.connect({ host, port, servername: host });
    socket.setTimeout(timeoutMs, () => finish(new Error("SMTP connection timed out")));
    socket.on("error", (err) => finish(err));

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\r\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line) continue;
        // Multi-line SMTP responses have '-' at index 3 (e.g., "250-SIZE ..."); wait for final space line.
        if (line.length >= 4 && line[3] === "-") continue;

        const code = Number(line.slice(0, 3));
        const cur = steps[stepIdx];
        if (!cur) {
          return finish(null, { ok: true, to: cleanTo, response: line });
        }

        if (code !== cur.expect) {
          return finish(
            new Error(`SMTP error at step ${stepIdx}: expected ${cur.expect}, got "${line}"`)
          );
        }

        stepIdx += 1;
        socket.write(`${cur.cmd}\r\n`);
        if (cur.cmd === "QUIT") {
          return finish(null, { ok: true, to: cleanTo, subject });
        }
      }
    });
  });
}

if (require.main === module) {
  (async () => {
    try {
      let raw = "";
      if (process.argv[2]) {
        raw = Buffer.from(process.argv[2], "base64").toString("utf8");
      } else {
        for await (const chunk of process.stdin) {
          raw += chunk.toString("utf8");
        }
      }
      const payload = JSON.parse(raw);
      const res = await sendGmailSmtp(payload);
      process.stdout.write(JSON.stringify(res));
    } catch (err) {
      process.stdout.write(JSON.stringify({ ok: false, error: err.message }));
      process.exitCode = 1;
    }
  })();
}

module.exports = { buildMimeMessage, dotStuff, sendGmailSmtp };
