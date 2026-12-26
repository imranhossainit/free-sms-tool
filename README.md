# Kindly SMS

A mobile-first, single-page interface for sending a short plain-text SMS from your own Android phone and SIM. The Node server keeps gateway credentials out of the browser, checks the destination and message, blocks common link/code patterns, and limits each IP address to five sends per hour.

## Run locally

Requires Node.js 18 or later.

```sh
npm start
```

Open `http://localhost:3000`.

## Send through your Android phone (local network)

This uses the open-source [SMS Gateway for Android](https://github.com/capcom6/android-sms-gateway). Install its Android app on a phone with an active SIM. The computer running this project and the phone must be connected to the same Wi-Fi/LAN.

1. Open the gateway app on Android, switch on **Local Server**, then tap **Start Service**.
2. In the app's Local Server section, note the phone's local IP address and Basic Auth username/password. The gateway API listens on port `8080`.
3. Start this website on the same computer as the phone's Wi-Fi network:

```powershell
npm start
```

4. Open `http://localhost:3000`, expand **Connect your Android phone**, and enter the exact IP, username, and password shown in the Android app. The settings stay in server memory until you restart it. Send a short test to a number you control first. The Android phone sends the message through its SIM, so carrier SMS bundle rates, international SMS charges, destination coverage, and operator restrictions apply. This app cannot guarantee delivery or response time.

## GitHub and deployment

GitHub Pages cannot run the Node `/api/send` endpoint and cannot access a private phone IP on your Wi-Fi. Keep this project running on the same local network as the Android gateway. Never commit gateway credentials. The web server listens only on `127.0.0.1`; do not expose it to the public internet.
"# free-sms-tool" 
