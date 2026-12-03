# Try RipeWise on your iPhone

RipeWise has no iPhone app in the App Store. You run it from your own Mac and open it on your iPhone with Expo Go. The Mac runs the model; the iPhone takes the photo and shows the result. It takes about 20 minutes the first time, mostly the model download.

You need a Mac and an iPhone on the same Wi-Fi, and access to this repository.

## 1. On the iPhone

Scan the code to install **Expo Go** from the App Store.

<img src="expo-go-qr.png" alt="QR code for Expo Go in the App Store" width="180">

Create a free Expo account at [expo.dev/signup](https://expo.dev/signup). Open Expo Go, tap the account icon in the top-right corner and sign in.

## 2. On the Mac, once

Open the Terminal app. If `brew --version` says "command not found", install Homebrew first and follow the "Next steps" it prints:

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Install the tools, including the model server. Node.js 24 is not linked by default, so the last two lines put it on your path (they assume an Apple silicon Mac; on an Intel Mac use `/usr/local/opt/node@24/bin`):

```sh
brew install just uv bun node@24 llama.cpp
echo 'export PATH="/opt/homebrew/opt/node@24/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

Get the project and install its packages:

```sh
git clone https://github.com/Lion504/RipeWise.git
cd RipeWise
just setup-backend
just setup-mobile
```

Download the model (about 750 MB):

```sh
mkdir -p models/qwen3.5-0.8b-addons-r29
curl -L -o models/qwen3.5-0.8b-addons-r29/Qwen3.5-0.8B-Q4_K_M.gguf https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora/resolve/main/base/Qwen3.5-0.8B-Q4_K_M.gguf
curl -L -o models/qwen3.5-0.8b-addons-r29/mmproj-BF16.gguf https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora/resolve/main/base/mmproj-BF16.gguf
```

Create the settings file and switch it to the model:

```sh
cp .env.example .env
sed -i '' 's/^MODEL_MODE=.*/MODEL_MODE=model/' .env
```

Sign in with the **same Expo account** as on the iPhone:

```sh
cd mobile && npx expo login && cd ..
```

## 3. Start it

```sh
just share-iphone
```

**A QR code** appears in the terminal. Scan it with the iPhone's Camera app and tap the link; RipeWise opens in Expo Go. If iOS asks to let Expo Go find devices on your local network, allow it.

Take a photo of a banana, apple or tomato. The Mac runs the model and sends the result back to the iPhone.

Stop with Ctrl-C. The app only works while this command runs.

## If it does not work

| You see | Do this |
| --- | --- |
| "You need to be signed in to Expo Go and Expo CLI" | Run `cd mobile && npx expo login`, then tap Try Again |
| "these accounts need to match" | Sign in to the same account on both, then restart `just share-iphone` |
| The app loads forever | Check the iPhone and the Mac are on the same Wi-Fi |
| "The assessment model is unavailable" | Check both model files finished downloading, then stop and run `just share-iphone` again |

Expo Go only opens a project from a laptop signed in to the same Expo account, so one person's QR code does not work on another person's iPhone.
