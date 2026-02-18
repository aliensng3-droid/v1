
import { IncomingMessage, ServerResponse } from 'http';
import net from 'net';
import tls from 'tls';
import { Buffer } from 'buffer';

const PREVIEW_MODE = false; 
const SOCKET_TIMEOUT = 15000; // Increased to 15s

interface VerificationResult {
    deliverable: boolean;
    reason: string;
    logs: string[];
    preview?: boolean;
}

interface SmtpConfig {
    host: string;
    port: number;
    user: string;
    pass: string;
    secure: boolean;
    fromEmail: string;
}

const createSmtpSocket = (config: SmtpConfig, logs: string[]): net.Socket | tls.TLSSocket => {
    const connectOpts = {
        host: config.host,
        port: config.port,
        rejectUnauthorized: false
    };

    // Force strict feedback for Port 587 users since we don't support STARTTLS upgrade here
    if (config.port === 587 && !config.secure) {
         logs.push('Warning: Port 587 (STARTTLS) is not supported in this lightweight mode.');
         logs.push('Switching to Port 465 (SSL/TLS) is recommended.');
    }

    if (config.secure) {
         logs.push(`Connecting via TLS to ${config.host}:${config.port}...`);
         return tls.connect(connectOpts);
    } else {
         logs.push(`Connecting via NET to ${config.host}:${config.port}...`);
         return net.createConnection(config.port, config.host);
    }
};

const runSmtpConversation = (config: SmtpConfig, email: string | null): Promise<VerificationResult> => {
    if (PREVIEW_MODE) {
        return new Promise(resolve => {
            setTimeout(() => resolve({
                deliverable: true,
                reason: 'Preview Mode',
                logs: ['Preview Mode: Simulated success.'],
                preview: true
            }), 1000);
        });
    }

    return new Promise((resolve) => {
        let isResolved = false;
        const logs: string[] = [];
        let step = 0;
        let success = false;
        let reason = 'Connection Timeout';
        let socket: net.Socket | tls.TLSSocket;
        let buffer = '';

        const done = (result: VerificationResult) => {
            if (!isResolved) {
                isResolved = true;
                if (socket && !socket.destroyed) socket.destroy();
                resolve(result);
            }
        };

        // Block 587 plain text attempts immediately to save user frustration
        if (config.port === 587 && !config.secure) {
            return done({
                deliverable: false,
                reason: 'Config Error: Port 587 requires STARTTLS (Not Supported)',
                logs: ['Please use Port 465 with SSL/TLS enabled for Gmail/Outlook/etc.']
            });
        }

        try {
            socket = createSmtpSocket(config, logs);
        } catch (e: any) {
            return done({ deliverable: false, reason: `Socket Error: ${e.message}`, logs });
        }

        socket.setTimeout(SOCKET_TIMEOUT);
        socket.setEncoding('utf8');

        const send = (msg: string, logMsg?: string) => {
            if (socket.writable) {
                logs.push(`C: ${logMsg || msg}`);
                socket.write(msg + '\r\n');
            }
        };

        socket.on('connect', () => logs.push('Socket connected.'));
        socket.on('secureConnect', () => logs.push('Secure connection established.'));

        socket.on('data', (data) => {
            buffer += data.toString();
            
            // Process line by line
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
                    if (code === 535) reason = 'Authentication Failed (Check Password/App Password)';
                    if (code === 530) reason = '530 - Access Denied (Use Port 465)';
                    done({ deliverable: false, reason, logs });
                    return;
                }

                if (line.charAt(3) === '-') continue; 

                // --- AUTH & SEND FLOW ---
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

export const verifyMiddleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.method !== 'POST') {
        next();
        return;
    }

    let body = '';
    req.on('data', chunk => {
        body += chunk.toString();
    });

    req.on('end', async () => {
        try {
            const payload = JSON.parse(body);
            const { email, smtpConfig, type } = payload;

            if (!smtpConfig || !smtpConfig.host || !smtpConfig.user || !smtpConfig.pass) {
                 res.statusCode = 200; 
                 res.setHeader('Content-Type', 'application/json');
                 res.end(JSON.stringify({ 
                    deliverable: false, 
                    reason: 'Config Missing', 
                    logs: ['Error: Please configure SMTP Transporter settings.'] 
                 }));
                 return;
            }

            // Determine if this is a simple auth check (test-connection) or a full verify (email param present)
            const targetEmail = type === 'test-connection' ? null : email;
            
            if (!targetEmail && type !== 'test-connection') {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ deliverable: false, reason: 'Invalid Email', logs: [] }));
                return;
            }

            const result = await runSmtpConversation(smtpConfig, targetEmail);

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));

        } catch (error: any) {
            console.error(error);
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ 
                deliverable: false, 
                reason: 'Internal Server Error', 
                logs: [`Exception: ${error.message}`] 
            }));
        }
    });
};
