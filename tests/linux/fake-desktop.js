// A stand-in for what the desktop says about the lock, on a bus of its own. It reads
// the state from a file for each question. Run by gjs, prints "ready".
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const [file] = ARGV, SESSION = '/org/freedesktop/login1/session/_31';
const state = () => JSON.parse(new TextDecoder().decode(GLib.file_get_contents(file)[1]));
const xml = (name, inside) => `<node><interface name="${name}">${inside}</interface></node>`;
const property = (name, type) => `<property name="${name}" type="${type}" access="read"/>`;
// Without this they are gone as soon as gjs tidies up.
const kept = [];
const bus = Gio.bus_get_sync(Gio.BusType.SESSION, null);
const serve = (name, path, kind, inside, object) => {
  const exported = Gio.DBusExportedObject.wrapJSObject(xml(kind, inside), object);
  exported.export(bus, path);
  kept.push(exported);
  Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.NONE, null, null);
};
serve('org.freedesktop.login1', '/org/freedesktop/login1/user/self', 'org.freedesktop.login1.User', property('Display', '(so)'),
  { get Display() { return new GLib.Variant('(so)', ['1', SESSION]); } });
serve('org.freedesktop.login1', SESSION, 'org.freedesktop.login1.Session', property('Active', 'b') + property('LockedHint', 'b'),
  { get Active() { return state().active; }, get LockedHint() { return state().hint; } });
const saver = state().saver;
if (saver) serve(saver, `/${saver.replaceAll('.', '/')}`, saver, '<method name="GetActive"><arg type="b" direction="out"/></method>', { GetActive: () => state().locked });
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => { print('ready'); return GLib.SOURCE_REMOVE; });
new GLib.MainLoop(null, false).run();
