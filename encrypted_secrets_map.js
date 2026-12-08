// Copyright (c) [2026] [Diridium Technologies Inc.  https://diridium.com]
//
// Encrypted secrets map. Keeps passwords encrypted in one Configuration Map entry and uses them in any
// field that takes ${}, with no JavaScript connector and no decrypt code in each channel.
//
// Fields that take ${} are Velocity templates, so they can call methods on objects in the global map.
// The global deploy script below puts an object named "secrets" there. Its get(name) decrypts one value
// from the "secrets" config map entry each time a field is resolved.
//
// The "secrets" config map entry is JSON, a name for each password and its EncryptionUtil.encrypt()
// output. Make the values with the helper at the bottom of this file, which prints the JSON on one line.
// An example entry (the config map holds only the {...} part):

var exampleSecretsEntry = {
    "dbPass": "{alg=AES/CBC/PKCS5Padding,cs=UTF-8,iv=ADOu8+l8XWcb//oV1vSg/A==}S+sVdaybugAveIr6JzyTNg==",
    "sftpPass": "{alg=AES/CBC/PKCS5Padding,cs=UTF-8,iv=Q9AvmSCW2pOLaFr6OQqX+w==}OhY5u8YT+NHAWTTMtiOT9rdGFbHLqHPbU7gvsKfLyos="
};

// In a password field:  ${secrets.get('dbPass')}  or  ${secrets.dbPass}
//
// Fields that resolve ${} this way, from the engine source: Database Reader and Writer, File Reader and
// Writer (every scheme: local, FTP, SFTP, SMB, WebDAV, S3), SMTP Sender, HTTP Sender, Web Service Sender,
// JMS Reader and Writer, Document Writer, the DICOM Sender passcode and DICOM keystore passwords, and the
// server SMTP settings. The HTTP Listener's authentication username and password list does not.
// Tested on OIE 4.7.0 with a Database Reader and Writer.
//
// Changing a secret: update the config map entry, then deploy something (any channel). $cfg inside this
// object sees the config map as it was at the last deploy, and the global deploy script runs on every
// deploy. A connection that is already open keeps its login until it reconnects.
// For a real-time view, read the live config map in get() instead of $cfg. Replace the "var value" line with:
//   var cfg = Packages.com.mirth.connect.server.controllers.ConfigurationController.getInstance().getConfigurationMap();
//   var value = JSON.parse(String(cfg.get('secrets')))[key];
// Then the next time a field is resolved it uses the new value, with no deploy.
//
// Never put decrypted values in a map. The Dashboard's Global Maps view shows map values: it shows this
// object as adapter1@..., but a decrypted object or map in $g shows the passwords.
//
// A failed lookup (no such name, or a value that does not decrypt) logs an ERROR naming the key, and the
// field comes out as its own text, so the other end sees a wrong password.
//
// The values only decrypt on the server whose keystore (appdata/keystore.jks) encrypted them.


// ---- Global deploy script (Channels, Edit Global Scripts, Deploy) ----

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


// ---- Helper: add or change one encrypted value ----
// Paste into the deploy script of a throwaway channel, set the name and password on the last line, and
// deploy it. The server log shows the new JSON for the "secrets" config map entry; paste it over the
// entry. Then delete the channel, since the password is in its script. The log gets only encrypted values.

function encryptSecret(name, password) {
    var current = $cfg('secrets');
    var map = current ? JSON.parse(current) : {};
    map[name] = String(EncryptionUtil.encrypt(password)).trim();
    logger.info('New value for the secrets config map entry: ' + JSON.stringify(map));
}

encryptSecret('dbPass', 'the-password');

return;
