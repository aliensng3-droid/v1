
import express from 'express';
import cors from 'cors';
import path from 'path';
import net from 'net';
import tls from 'tls';
import { fileURLToPath } from 'url';
import { Buffer } from 'buffer';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const SOCKET_TIMEOUT = 20000; // Increased timeout for cloud environments

// Middleware
app.use(cors());
app.use(express.json());

// Serve Static Frontend (Vite Build)
// Robust Resolution Strategy for Railway/Container environments
let DIST_DIR = path.resolve(__dirname, '../dist');

if (!fs.existsSync(DIST_DIR)) {
    // Fallback 1: Root dist
    const rootDist = path.join(process.cwd(), 'dist');
    if (fs.existsSync(rootDist)) {
        DIST_DIR = rootDist;
    } else {
        // Fallback 2: Check standard Vite output location
        const possiblePath = path.resolve(__dirname, '../../dist');
        if (fs.existsSync(possiblePath)) {
             DIST_DIR = possiblePath;
        }
    }
}

console.log(`[System] Serving static files from: ${DIST_DIR}`);
if (!fs.existsSync(DIST_DIR)) {
    console.error(`[Critical] 'dist' directory not found. Ensure 'npm run build' executed successfully.`);
}

app.use(express.static(DIST_DIR));

// --- SMTP Logic ---
const createSmtpSocket = (config, logs) => {
    // Railway and other cloud providers often have issues with IPv6 default binding
    // We force family: 4 to ensure we use IPv4
    const connectOpts = {
        host: config.host,
        port: config.port,
        rejectUnauthorized: false,
        family: 4 
    };

    if (config.port === 587 && !config.secure) {
         logs.push('Warning: Port 587 (STARTTLS) is not supported in this lightweight mode.');
         logs.push('Switching to Port 465 (SSL/TLS) is recommended.');
    }

    if (config.secure) {
         logs.push(`Connecting via TLS to ${config.host}:${config.port} (IPv4)...`);
         return tls.connect(connectOpts);
    } else {
         logs.push(`Connecting via NET to ${config.host}:${config.port} (IPv4)...`);
         return net.createConnection({
             port: config.port,
             host: config.host,
             family: 4
         });
    }
};

const runSmtpConversation = (config, email) => {
    return new Promise((resolve) => {
        let isResolved = false;
        const logs = [];
        let step = 0;
        let success = false;
        let reason = 'Connection Timeout';
        let socket;
        let buffer = '';

        const done = (result) => {
            if (!isResolved) {
                isResolved = true;
                if (socket && !socket.destroyed) socket.destroy();
                resolve(result);
            }
        };

        if (config.port === 587 && !config.secure) {
            return done({
                deliverable: false,
                reason: 'Config Error: Port 587 requires STARTTLS (Not Supported)',
                logs: ['Please use Port 465 with SSL/TLS enabled for Gmail/Outlook/etc.']
            });
        }

        try {
            socket = createSmtpSocket(config, logs);
        } catch (e) {
            return done({ deliverable: false, reason: `Socket Error: ${e.message}`, logs });
        }

        socket.setTimeout(SOCKET_TIMEOUT);
        socket.setEncoding('utf8');

        const send = (msg, logMsg) => {
            if (socket.writable) {
                logs.push(`C: ${logMsg || msg}`);
                socket.write(msg + '\r\n');
            }
        };

        socket.on('connect', () => logs.push('Socket connected.'));
        socket.on('secureConnect', () => logs.push('Secure connection established.'));

        socket.on('data', (data) => {
            buffer += data.toString();
            let boundary = buffer.indexOf('\n');
            while (boundary !== -1) {
                let line = buffer.substring(0, boundary).trim();
                buffer = buffer.substring(boundary + 1);
                boundary = buffer.indexOf('\n');

                if (!line) continue;
                logs.push(`S: ${line}`);

                const code = parseInt(line.substring(0, 3));
                if (isNaN(code)) continue;

                if (code >= 400) {
                    reason = `${code} - SMTP Error`;
                    if (code === 535) reason = 'Authentication Failed';
                    if (code === 530) reason = '530 - Access Denied (Use Port 465)';
                    if (code === 550) reason = '550 - Address Rejected';
                    done({ deliverable: false, reason, logs });
                    return;
                }

                if (line.charAt(3) === '-') continue; 

                if (step === 0 && code === 220) {
                    step = 1;
                    send(`EHLO localhost`);
                } else if (step === 1 && code === 250) {
                    step = 2;
                    send('AUTH LOGIN');
                } else if (step === 2 && code === 334) {
                    step = 3;
                    const b64User = Buffer.from(config.user).toString('base64');
                    send(b64User, '<BASE64_USER>');
                } else if (step === 3 && code === 334) {
                    step = 4;
                    const b64Pass = Buffer.from(config.pass).toString('base64');
                    send(b64Pass, '<BASE64_PASS>');
                } else if (step === 4 && code === 235) {
                    logs.push('Authentication Successful.');
                    if (!email) {
                        // Test Connection Mode
                        success = true;
                        reason = 'Authentication Successful';
                        send('QUIT');
                        done({ deliverable: true, reason, logs });
                        return;
                    } else {
                        // Verification Mode
                        step = 5;
                        send(`MAIL FROM:<${config.fromEmail || config.user}>`);
                    }
                } else if (step === 5 && code === 250) {
                    step = 6;
                    send(`RCPT TO:<${email}>`);
                } else if (step === 6 && (code === 250 || code === 251)) {
                    success = true;
                    reason = '250 OK - Address Accepted';
                    step = 7;
                    send('QUIT');
                    done({ deliverable: true, reason, logs });
                }
            }
        });

        socket.on('timeout', () => {
            logs.push(`Error: Connection timed out after ${SOCKET_TIMEOUT}ms.`);
            done({ deliverable: false, reason: 'SMTP_TIMEOUT', logs });
        });

        socket.on('error', (err) => {
            logs.push(`Error: ${err.message}`);
            done({ deliverable: false, reason: 'Connection Failed', logs });
        });

        socket.on('end', () => {
            if (!isResolved) done({ deliverable: success, reason: success ? 'OK' : 'Closed unexpectedly', logs });
        });
    });
};

// --- API Route ---
app.post('/api/verify', async (req, res) => {
    try {
        const { email, smtpConfig, type } = req.body;
        
        if (!smtpConfig || !smtpConfig.host) {
            return res.status(200).json({ 
                deliverable: false, 
                reason: 'Config Missing', 
                logs: ['Error: SMTP credentials not provided.'] 
            });
        }

        const targetEmail = type === 'test-connection' ? null : email;
        const result = await runSmtpConversation(smtpConfig, targetEmail);
        
        res.json(result);
    } catch (error) {
        console.error("Verification Error:", error);
        res.status(500).json({ 
            deliverable: false, 
            reason: 'Internal Server Error', 
            logs: [`Exception: ${error.message}`] 
        });
    }
});

// Health Check
app.get('/health', (req, res) => res.send('OK'));

// SPA Fallback
app.get('*', (req, res) => {
    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
    } else {
        res.status(404).send('Application not built. Run "npm run build" first.');
    }
});

// Start Server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Backend server running on port ${PORT}`);
});
