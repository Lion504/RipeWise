# Try RipeWise on your iPhone

RipeWise has no iPhone app in the App Store. You run it from your own computer (Mac, Windows or Linux) and open it on your iPhone with Expo Go. The computer runs the model; the iPhone takes the photo and shows the result. It takes about 20 minutes the first time, mostly installing tools and the model download.

You need a computer and an iPhone on the same Wi-Fi. On a Wi-Fi that keeps devices apart (eduroam, most campus, office and guest networks), see [On a campus or guest Wi-Fi](#on-a-campus-or-guest-wi-fi).

## 1. On the iPhone

Scan the code to install **Expo Go** from the App Store.

<img src="expo-go-qr.png" alt="QR code for Expo Go in the App Store" width="180">

Create a free Expo account at [expo.dev/signup](https://expo.dev/signup). Open Expo Go, tap the account icon in the top-right corner and sign in.

## 2. On the computer, once

First install the tools, including the model server. Pick your system.

### Mac

Open the Terminal app. If `brew --version` says "command not found", install Homebrew first and follow the "Next steps" it prints:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Node.js 24 is not linked by default, so the last two lines put it on your path (they assume an Apple silicon Mac; on an Intel Mac use `/usr/local/opt/node@24/bin`):

```sh
brew install just uv bun node@24 llama.cpp
echo 'export PATH="/opt/homebrew/opt/node@24/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

### Windows

Open **PowerShell** and install the tools with winget (it comes with Windows 10 and 11):

```powershell
winget install -e --id Git.Git
winget install -e --id Casey.Just
winget install -e --id astral-sh.uv
winget install -e --id Oven-sh.Bun
winget install -e --id OpenJS.NodeJS.24
winget install -e --id ggml.llamacpp
```

Close PowerShell and open it again, so it finds the new tools. The Windows steps have not been tested yet; if one fails, please tell us in an issue.

### Linux

These steps are for Ubuntu or Debian on a 64-bit Intel or AMD computer, and need no administrator rights. Git, curl and unzip are usually installed; if not, run `sudo apt install git curl unzip`. In a terminal:

```sh
curl -LsSf https://astral.sh/uv/install.sh | sh
curl -fsSL https://bun.sh/install | bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh | bash
```

Close the terminal and open a new one. Then install Node.js 24, just, and the llama.cpp model server:

```sh
nvm install 24
uv tool install rust-just
mkdir -p ~/.local/llama.cpp
curl -fsSL https://github.com/ggml-org/llama.cpp/releases/download/b13019/llama-b13019-bin-ubuntu-x64.tar.gz | tar -xz -C ~/.local/llama.cpp
echo 'export PATH="$HOME/.local/llama.cpp/llama-b13019:$PATH"' >> ~/.bashrc
```

Close the terminal and open a new one again. On an ARM computer, use `llama-b13019-bin-ubuntu-arm64.tar.gz` in the `curl` line; the other lines stay the same.

### On every system

From here on the commands are the same on Mac, Windows and Linux. Get the project and install its packages:

```sh
git clone https://github.com/Lion504/RipeWise.git
cd RipeWise
just setup-backend
just setup-mobile
```

Download the model (about 813 MB) from Hugging Face. This gets the same model release as the Android app and checks every file:

```sh
just model-download
```

After a model update, run it again: it downloads only the files that changed.

Create the settings file and switch it to the model:

```sh
just use-model
```

Sign in with the **same Expo account** as on the iPhone:

```sh
just expo-login
```

It opens a browser to sign in. On a computer without a screen or browser (for example over SSH), use `just expo-login --no-browser`, which asks for the username and password in the terminal.

## 3. Start it

```sh
just share-iphone
```

**A QR code** appears in the terminal. Scan it with the iPhone's Camera app and tap the link; RipeWise opens in Expo Go. If iOS asks to let Expo Go find devices on your local network, allow it.

The first time, **Windows** asks whether to allow Python and Node.js on networks: allow **Private networks**, and check that your Wi-Fi is set to Private in Windows settings. On **Linux** with the ufw firewall switched on, open the two ports to your home network, for example `sudo ufw allow from 192.168.0.0/16 to any port 8000,8081 proto tcp` (use `10.0.0.0/8` instead if your Wi-Fi addresses start with 10.).

Take a photo of a banana, apple or tomato. The computer runs the model and sends the result back to the iPhone.

Stop with Ctrl-C. The app only works while this command runs.

## On a campus or guest Wi-Fi

Some networks let every device reach the internet but not each other: eduroam, and most campus, office and guest Wi-Fi. The app then loads forever in Expo Go. There are two ways around it.

**The iPhone's hotspot.** Turn on Personal Hotspot on the iPhone, join it from the computer, and run `just share-iphone` as above. Nothing else to install.

**A tunnel.** The computer and the iPhone stay on their own networks, and the iPhone reaches the computer over the internet through [Cloudflare quick tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/). Install `cloudflared` once (no Cloudflare account is needed):

- Mac: `brew install cloudflared`
- Windows: `winget install -e --id Cloudflare.cloudflared`, then open a new PowerShell
- Linux: follow [Cloudflare's downloads page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/)

Then start with:

```sh
just share-iphone --tunnel
```

It prints a QR code as before. Each run gets two new random `trycloudflare.com` addresses, one for the app and one for the backend. Anyone who has an address can reach the app and the backend until you stop the command, so do not post them. Photos you scan travel through Cloudflare to your computer. The tunnel mode has not been tested on Windows or Linux yet.

## If it does not work

| You see | Do this |
| --- | --- |
| "You need to be signed in to Expo Go and Expo CLI" | Run `just expo-login`, then tap Try Again |
| "these accounts need to match" | Sign in to the same account on both, then restart `just share-iphone` |
| The app loads forever | Check the iPhone and the computer are on the same Wi-Fi, and that the firewall allows ports 8000 and 8081 (see above). On eduroam or another campus or guest Wi-Fi, see [On a campus or guest Wi-Fi](#on-a-campus-or-guest-wi-fi) |
| With `--tunnel`, the app opens but a scan cannot reach the server | The app kept an older server address. Open Settings in the app and enter the "Backend address" the command printed |
| "Something already uses port 8081" | Another Expo is still running: stop it, then run the command again |
| The address after "Waiting for the backend at" is not your Wi-Fi address (for example with a VPN on) | Add `LAN_IP=` and the computer's Wi-Fi address to `.env`, then run `just share-iphone` again |
| "llama-server was not found" | Install llama.cpp as shown for your system, then open a new terminal |
| "The assessment model is unavailable" | Run `just model-download` again (it only fetches what is missing or damaged), then stop and run `just share-iphone` again |

Expo Go only opens a project from a computer signed in to the same Expo account, so one person's QR code does not work on another person's iPhone.
