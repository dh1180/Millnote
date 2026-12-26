package com.millnote.vision;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Per-install bearer. Store only a versioned, authenticated ciphertext outside backups. */
final class DeviceToken {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "millnote-device-v1";
    private static final int IV_BYTES = 12, TOKEN_BYTES = 32, TAG_BYTES = 16;
    private static final char[] HEX = "0123456789abcdef".toCharArray();

    private DeviceToken() {}

    static synchronized String load(File noBackupDir) throws Exception {
        AtomicFile record = new AtomicFile(new File(noBackupDir, "approval.bin"));
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (record.getBaseFile().isFile()) {
            // A corrupt or restored record must never silently change the device identity.
            if (key == null) throw new IllegalStateException();
            return unwrap(key, record.readFully());
        }
        if (key == null) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).setRandomizedEncryptionRequired(true).build());
            key = generator.generateKey();
        }
        byte[] sealed = generate(key);
        FileOutputStream stream = record.startWrite();
        try {
            stream.write(sealed);
            record.finishWrite(stream);
        } catch (Exception e) {
            record.failWrite(stream);
            throw e;
        }
        byte[] saved = record.readFully();
        if (!Arrays.equals(sealed, saved)) throw new IllegalStateException();
        return unwrap(key, saved);
    }

    static byte[] generate(SecretKey key) throws Exception {
        byte[] secret = new byte[TOKEN_BYTES];
        try {
            new SecureRandom().nextBytes(secret);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            if (iv.length != IV_BYTES) throw new IllegalStateException();
            byte[] encrypted = cipher.doFinal(secret);
            byte[] sealed = new byte[1 + IV_BYTES + encrypted.length];
            sealed[0] = 1;
            System.arraycopy(iv, 0, sealed, 1, IV_BYTES);
            System.arraycopy(encrypted, 0, sealed, IV_BYTES + 1, encrypted.length);
            return sealed;
        } finally { Arrays.fill(secret, (byte) 0); }
    }

    static String unwrap(SecretKey key, byte[] sealed) throws Exception {
        if (sealed.length != 1 + IV_BYTES + TOKEN_BYTES + TAG_BYTES || sealed[0] != 1)
            throw new IllegalArgumentException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BYTES * 8, sealed, 1, IV_BYTES));
        byte[] raw = cipher.doFinal(sealed, 1 + IV_BYTES, TOKEN_BYTES + TAG_BYTES);
        char[] token = new char[2 * TOKEN_BYTES];
        try {
            for (int i = 0; i < raw.length; i++) {
                token[2*i] = HEX[(raw[i] >>> 4) & 15];
                token[2*i + 1] = HEX[raw[i] & 15];
            }
            return new String(token);
        } finally {
            Arrays.fill(raw, (byte) 0);
            Arrays.fill(token, '\0');
        }
    }
}
