
import http from 'http';
import fs from 'fs';
import path from 'path';
import net from 'net';
import tls from 'tls';
import { fileURLToPath } from 'url';
import { Buffer } from 'buffer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 8080;
const DIST_DIR = path.join(__dirname, 'dist');
const SOCKET_TIMEOUT = 15000;

// --- SMTP LOGIC (Ported from verifyMiddleware.ts) ---
const createSmtpSocket = (config, logs) => {
    const connectOpts = {
        host: config.host,
        port: config.port,
        rejectUnauthorized: false
    };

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
                    if (code === 535) reason = 'Authentication Failed (Check Password/App Password)';
                    if (code === 530) reason = '530 - Access Denied (Use Port 465)';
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
                        success = true;
                        reason = 'Authentication Successful';
                        send('QUIT');
                        done({ deliverable: true, reason, logs });
                        return;
                    } else {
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

// --- HTTP SERVER ---

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpg',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  // CORS
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  // API Route
  if (req.url === '/api/verify' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const { email, smtpConfig, type } = payload;
        
        if (!smtpConfig || !smtpConfig.host) {
             res.writeHead(200, { 'Content-Type': 'application/json' });
             res.end(JSON.stringify({ deliverable: false, reason: 'Config Missing', logs: [] }));
             return;
        }

        const targetEmail = type === 'test-connection' ? null : email;
        const result = await runSmtpConversation(smtpConfig, targetEmail);
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ deliverable: false, reason: 'Server Error', logs: [e.message] }));
      }
    });
    return;
  }

  // Static File Serving
  let filePath = path.join(DIST_DIR, req.url === '/' ? 'index.html' : req.url);
  
  if (!filePath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end();
      return;
  }

  const ext = path.extname(filePath).toLowerCase();
  
  fs.access(filePath, fs.constants.F_OK, (err) => {
    if (err) {
      // SPA Fallback to index.html for unknown routes (React Router support)
      if (!ext || !MIME_TYPES[ext]) {
         fs.readFile(path.join(DIST_DIR, 'index.html'), (error, content) => {
             if (error) {
                 res.writeHead(500);
                 res.end('Error loading index.html');
             } else {
                 res.writeHead(200, { 'Content-Type': 'text/html' });
                 res.end(content);
             }
         });
      } else {
         res.writeHead(404);
         res.end();
      }
      return;
    }

    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    fs.readFile(filePath, (error, content) => {
       if (error) {
           res.writeHead(500);
           res.end('File Error');
       } else {
           res.writeHead(200, { 'Content-Type': contentType });
           res.end(content);
       }
    });
  });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Production server running on port ${PORT}`);
});
