# Security

## Report a problem

Please do not open a public issue for a security problem. Use **Report a vulnerability** in the **Security** tab of this repository. Say what an attacker could do and how to repeat it. Never attach your own `session.db`, `afterimage.db` or saved files.

Fixes go into the latest version only.

## What Afterimage protects

- The page listens on `127.0.0.1`, so other computers cannot reach it.
- Other websites open in your browser cannot read it or make it act. It checks the `Host`, `Sec-Fetch-Site` and `Content-Type` headers of requests and sends a strict content security policy.
- Files are served only as plain picture, video and sound types, whatever type the sender claims.
- Packages are pinned to exact versions, and their install scripts do not run.

## What it does not protect

- Other programs and people using your computer account can open the page and the saved files. Nothing is encrypted.
- `session.db` gives full access to your WhatsApp. If someone may have copied it, open **Linked devices** on your phone and log out **Afterimage** at once.
