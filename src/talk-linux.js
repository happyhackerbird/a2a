// The two windows of a released talk on Linux, run by gjs with GTK 3. The text comes
// on standard input, the rest as arguments. Nothing of it becomes code.
//   release <to>              prints "allow" or "cancel"
//   countdown <to> <seconds>  prints "send", "stop" or "locked"
// GTK 3 and not 4 as in dialog-linux.js: only there can a program put a window into a
// corner, above the others, that never takes the keyboard. That needs X11, which GNOME
// and KDE have under Wayland too (Xwayland). Without it the countdown does not work,
// and nothing leaves.
import Gtk from 'gi://Gtk?version=3.0';
import Gdk from 'gi://Gdk?version=3.0';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import System from 'system';

const [mode, to, seconds] = ARGV;
const SAVERS = [['org.gnome.ScreenSaver', '/org/gnome/ScreenSaver'], ['org.freedesktop.ScreenSaver', '/org/freedesktop/ScreenSaver']];

function readText() {
  const out = Gio.MemoryOutputStream.new_resizable();
  out.splice(new GioUnix.InputStream({ fd: 0 }), Gio.OutputStreamSpliceFlags.CLOSE_TARGET, null);
  // Stops with an error if the text is not valid UTF-8.
  return new TextDecoder('utf-8', { fatal: true }).decode(out.steal_as_bytes().toArray());
}

function column(...parts) {
  const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 12, margin: 12 });
  for (const part of parts) box.add(part);
  return box;
}

const label = (text) => new Gtk.Label({ label: text, xalign: 0, wrap: true });

function textBox(text) {
  const view = new Gtk.TextView({ editable: false, cursor_visible: false, monospace: true, wrap_mode: Gtk.WrapMode.WORD_CHAR });
  view.buffer.set_text(text, -1);
  const box = new Gtk.ScrolledWindow({ vexpand: true, shadow_type: Gtk.ShadowType.IN, overlay_scrolling: false });
  box.add(view);
  return box;
}

function release(text) {
  let answer = 'cancel';
  const window = new Gtk.Window({ title: 'a2a: let messages leave without a click?', default_width: 560, default_height: 480 });
  const cancel = new Gtk.Button({ label: 'Cancel' });
  // As in dialog-linux.js: no key can allow it, only a click.
  const allow = new Gtk.Button({ label: 'Allow', can_focus: false });
  cancel.connect('clicked', () => window.close());
  allow.connect('clicked', () => { answer = 'allow'; window.close(); });
  const buttons = new Gtk.Box({ spacing: 12, halign: Gtk.Align.END });
  buttons.add(cancel);
  buttons.add(allow);
  window.add(column(label(`To: ${to}\nNot in a session with client data.`), textBox(text), buttons));
  window.connect('key-press-event', (_, event) => { if (event.get_keyval()[1] !== Gdk.KEY_Escape) return false; window.close(); return true; });
  window.connect('destroy', () => Gtk.main_quit());
  window.show_all();
  cancel.grab_focus();
  window.present();
  Gtk.main();
  return answer;
}

const ask = (bus, name, path, kind, method, args = null) => Gio.bus_get_sync(bus, null)
  .call_sync(name, path, kind, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 1000, null).recursiveUnpack()[0];
const login = (path, kind, name) => ask(Gio.BusType.SYSTEM, 'org.freedesktop.login1', path, 'org.freedesktop.DBus.Properties', 'Get',
  new GLib.Variant('(ss)', [`org.freedesktop.login1.${kind}`, name]));

// Also true if it cannot be found out, or if another user is at the screen.
function isLocked() {
  try {
    const [, session] = login('/org/freedesktop/login1/user/self', 'User', 'Display');
    if (login(session, 'Session', 'Active') !== true || login(session, 'Session', 'LockedHint') !== false) return true;
  } catch { return true; }
  // Not every desktop has both, and not every lock sets the hint above.
  const says = SAVERS.map(([name, path]) => { try { return ask(Gio.BusType.SESSION, name, path, name, 'GetActive'); } catch { return null; } });
  return says.includes(true) || !says.includes(false);
}

// A small window in the lower right corner, above the others and on every desktop. As a
// popup it never gets the keyboard.
function countdown(text) {
  if (!(Number(seconds) > 0)) throw new Error('No time for the countdown');
  if (isLocked()) return 'locked';
  let stopped = false;
  const window = new Gtk.Window({ type: Gtk.WindowType.POPUP, title: 'a2a: countdown', default_width: 400, default_height: 260 });
  const left = new Gtk.Label({ xalign: 0, hexpand: true }), stop = new Gtk.Button({ label: 'Stop' }), row = new Gtk.Box({ spacing: 12 });
  // Already when the mouse button or the finger goes down: the time could end before it comes up.
  stop.connect('pressed', () => { stopped = true; });
  stop.connect('clicked', () => { stopped = true; });
  row.add(left);
  row.add(stop);
  const frame = new Gtk.Frame({ shadow_type: Gtk.ShadowType.OUT });
  frame.add(column(label(`a2a: to ${to}`), textBox(text), row));
  window.add(frame);
  const display = Gdk.Display.get_default(), area = (display.get_primary_monitor() ?? display.get_monitor(0)).get_workarea();
  frame.show_all();
  window.connect('size-allocate', (_, size) => window.move(area.x + area.width - size.width - 16, area.y + area.height - size.height - 16));
  window.show();
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => GLib.SOURCE_CONTINUE);
  const context = GLib.MainContext.default(), now = () => GLib.get_monotonic_time() / 1e6;
  for (const end = now() + Number(seconds); ;) {
    const rest = Math.ceil(end - now());
    if (isLocked()) return 'locked';
    // Only when it is another one: each change draws the window and wakes this loop.
    const says = `Leaves by itself in ${Math.max(rest, 0)} s`;
    if (left.label !== says) left.label = says;
    // Every click so far is seen before the time counts.
    while (context.pending()) context.iteration(false);
    if (stopped) return 'stop';
    if (!window.get_mapped()) throw new Error('The window is not shown');
    if (rest <= 0) return 'send';
    context.iteration(true);
  }
}

if (mode !== 'release' && mode !== 'countdown') throw new Error('Unknown window');
const text = readText();
if (mode === 'countdown') {
  // Some desktops and terminals set it to Wayland, and it would win.
  GLib.unsetenv('GDK_BACKEND');
  Gdk.set_allowed_backends('x11');
}
if (!Gtk.init_check(null)[0]) throw new Error('No screen');
print(mode === 'release' ? release(text) : countdown(text));
System.exit(0);
