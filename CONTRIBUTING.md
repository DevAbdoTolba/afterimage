# Contributing

Bug reports and small, focused pull requests are welcome. For a larger change, open an issue first.

## Never share private data

Do not put real messages, names, phone numbers, saved files, `session.db` or `afterimage.db` in an issue, a test or a screenshot. Use **Copy report** in Activity, and read it before you paste it.

## Work on it

```
npm install
npm start         in one terminal, for the data
npm run dev       in another, for the page while you edit
npm test
npm run build     writes public/, commit it with your change
```

To keep your own messages out of the way, set `AFTERIMAGE_DIR` to an empty folder while you work.

## The code

```
start.js          checks Node.js, installs packages, starts the app
src/app.js        connects the parts below
src/whatsapp.js   connection, capture, downloads, copies to your own chat
src/once.js       finds view-once media inside a message
src/store.js      SQLite database, media and profile pictures
src/log.js        one log for the page and the terminal
src/server.js     local web server
web/              the page, as you edit it
public/           the page, built and ready, so running it needs no build
```

The app runs on two packages: `baileys` for WhatsApp and `uqr` for the QR code. The page is made with React, Base UI and three.js, and those are needed only to change it. In `web/`, `world.js` draws the scene behind everything, `code.js` the QR code, and `ui.jsx` holds every control and the glass they are made of.

Please keep it that way: few packages, nothing sent anywhere but WhatsApp, and nothing stored outside the data folder.

`web/react-bits/` is by David Haz and has [its own license](public/licenses/react-bits.txt). Changes made to it here are marked "Afterimage" in the code.

By sending a change you agree that it is published under the [MIT License](LICENSE).
