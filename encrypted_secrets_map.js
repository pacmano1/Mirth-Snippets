// Copyright (c) [2026] [Diridium Technologies Inc.  https://diridium.com]
//
// Encrypted secrets map. Keeps passwords encrypted in one Configuration Map entry and uses them in any
// field that takes ${}, with no JavaScript connector and no decrypt code in each channel.
//
// Fields that take ${} are Velocity templates, so they can call methods on objects in any map the field
// can see: the global map everywhere, and the channel's global channel map in that channel's connectors.
// Destinations also see the message's maps ($c and the others); a source has no message yet when it
// resolves its fields. Step 3 puts an object named "secrets" in the global map so every channel sees it;
// a channel's deploy script can use $gc instead to keep it to that channel. The object's get(name)
// decrypts one value from the "secrets" config map entry each time a field is resolved.
//
// Fields that resolve ${} this way, from the engine source: Database Reader and Writer, File Reader and
// Writer (every scheme: local, FTP, SFTP, SMB, WebDAV, S3), SMTP Sender, HTTP Sender, Web Service Sender,
// JMS Reader and Writer, Document Writer, the DICOM Sender passcode and DICOM keystore passwords, and the
// server SMTP settings. The HTTP Listener's authentication username and password list does not.
// Tested on OIE 4.7.0 with a Database Reader and Writer.


// ---- Step 1: make an encrypted value ----
// Paste into the deploy script of a throwaway channel, set the name and password on the last line, and
// deploy it. The server log shows the new JSON for the "secrets" config map entry, with any values
// already in the entry kept. Run it once for each password. Then delete the channel, since the password
// is in its script. The log gets only encrypted values.

function encryptSecret(name, password) {
    var current = $cfg('secrets');
    var map = current ? JSON.parse(current) : {};
    map[name] = String(EncryptionUtil.encrypt(password)).trim();
    logger.info('New value for the secrets config map entry: ' + JSON.stringify(map));
}

encryptSecret('dbPass', 'the-password');

return;


// ---- Step 2: put the JSON in the "secrets" config map entry ----
// Settings, Configuration Map: paste the JSON from the log over the value of the key named secrets.
// Each value is the whole string encrypt() returns: a {alg=...,cs=...,iv=...} header giving the cipher,
// the charset and a random IV, then the encrypted password in base64. decrypt() reads the header, so
// paste each string as it is. An example entry (the config map holds only the {...} part):

var exampleSecretsEntry = {
    "dbPass": "{alg=AES/CBC/PKCS5Padding,cs=UTF-8,iv=ADOu8+l8XWcb//oV1vSg/A==}S+sVdaybugAveIr6JzyTNg==",
    "sftpPass": "{alg=AES/CBC/PKCS5Padding,cs=UTF-8,iv=Q9AvmSCW2pOLaFr6OQqX+w==}OhY5u8YT+NHAWTTMtiOT9rdGFbHLqHPbU7gvsKfLyos="
};


// ---- Step 3: global deploy script (Channels, Edit Global Scripts, Deploy) ----

var secrets = new JavaAdapter(java.lang.Object, {
    get: function(name) {
        var key = String(name);
        try {
            var value = JSON.parse($cfg('secrets'))[key];
            if (value == null) {
                throw new Error('no entry named ' + key);
            }
            return String(EncryptionUtil.decrypt(value));
        } catch (e) {
            logger.error('secrets.get(' + key + ') failed: ' + e);
            throw e;
        }
    }
});
$g('secrets', secrets);

return;


// ---- Step 4: use it in a field ----
// In a password field:  ${secrets.get('dbPass')}  or  ${secrets.dbPass}
//
// Changing a secret: run step 1 again, paste the new JSON over the entry, then deploy something (any
// channel). $cfg inside the secrets object sees the config map as it was at the last deploy, and the
// global deploy script runs on every deploy. A connection that is already open keeps its login until it
// reconnects.
// For a real-time view, read the live config map in get() instead of $cfg. Replace the "var value" line with:
//   var cfg = Packages.com.mirth.connect.server.controllers.ConfigurationController.getInstance().getConfigurationMap();
//   var value = JSON.parse(String(cfg.get('secrets')))[key];
// Then the next time a field is resolved it uses the new value, with no deploy.
//
// Anyone who can edit a channel can read any secret: a field such as a File Writer template set to
// ${secrets.get('dbPass')} writes the password out. Putting the object in $gc from one channel's deploy
// script, instead of $g from the global deploy script, limits it to that channel, but that channel's
// editors can still read every name in the entry unless get() only allows the names the channel needs.
//
// Never put decrypted values in a map. The Dashboard's Global Maps view shows the global and global
// channel maps, and the source, channel, connector and response maps are saved with each message in the
// Development and Production storage modes, where the message browser shows them. The secrets object
// itself shows as adapter1@..., not a password.
//
// A failed lookup (no such name, or a value that does not decrypt) logs an ERROR naming the key, and the
// field comes out as its own text, so the other end sees a wrong password.
//
// The values only decrypt on the server whose keystore (appdata/keystore.jks) encrypted them.
