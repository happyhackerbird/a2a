# A Linux without a screen, with what src/dialog-linux.js and src/talk-linux.js need and a program that
# moves a simulated mouse and keyboard on a hidden X11 screen.
FROM node:24-trixie-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends gjs gir1.2-gtk-4.0 gir1.2-gtk-3.0 dbus xvfb xdotool x11-utils xclip fonts-dejavu-core >/dev/null
