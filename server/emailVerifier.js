
const express = require('express');
const cors = require('cors');
const dns = require('dns');
const net = require('net');
const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

const TIMEOUT = 8000; // 8 seconds timeout per connection

/**
 * Resolves MX records for a domain.
 */
const resolveMx = (domain) => {
    return new Promise((resolve, reject) => {
        dns.resolveMx(domain, (err, addresses) => {
            if (err || !addresses || addresses.length === 0) {
                return resolve([]);
            }
            // Sort by priority (lowest number is highest priority)
            resolve(addresses.sort((a, b) => a.priority - b.priority));
        });
    });
};

/**
 * Performs an SMTP handshake to verify existence.
 */
const checkSmtp = (mxRecord, email) => {
    return new Promise((resolve) => {
        const logs = [];
        const domain = email.split('@')[1];
        let step = 0; // 0: Connect, 1: HELO, 2: MAIL FROM, 3: RCPT TO
        let deliverable = false;
        let reason = 'Connection Timeout';
        
        logs.push(`Connecting to MX: ${mxRecord.exchange} (Priority: ${mxRecord.priority})...`);

        const socket = net.createConnection(25, mxRecord.exchange);
        socket.setTimeout(TIMEOUT);
        socket.setEncoding('utf8');

        const send = (msg) => {
            logs.push(`C: ${msg}`);
            socket.write(msg + '\r\n');
        };

        socket.on('connect', () => {
            logs.push(`Connected to ${mxRecord.exchange}.`);
        });

        socket.on('data', (data) => {
            // SMTP can send multiple lines. We only care about the response code of the last line usually, 
            // but strictly processing line by line is safer.
            const lines = data.toString().split('\n');
            
            for (let line of lines) {
                line = line.trim();
                if (!line) continue;
                
                logs.push(`S: ${line}`);
                
                const code = parseInt(line.substring(0, 3));
                if (isNaN(code)) continue;

                // Handle Errors (4xx temporary, 5xx permanent)
                if (code >= 400) {
                    if (step === 3) { // Error during RCPT TO
                        reason = `${code} - Rejected`;
                        if (line.includes('550')) reason = '550 - User unknown or policy rejection';
                        if (line.includes('blocked')) reason = 'Blocked by spam filter';
                    } else if (code === 421) {
                        reason = '421 - Service not available';
                    } else if (code === 554) {
                        reason = '554 - Transaction failed';
                    } else {
                        reason = `SMTP Error ${code}`;
                    }
                    socket.end();
                    return;
                }

                // State Machine
                // Note: Some servers send multiple 220 or 250 lines (ESMTP). 
                // We typically wait for the line starting with "Code " (space) or end of buffer.
                // Simplified logic: If code is 2xx/3xx, proceed to next step if not multiline continuation (Code-)
                
                if (line.charAt(3) === '-') continue; // Skip multiline intermediate responses

                if (step === 0 && code === 220) {
                    step++;
                    send(`HELO verifeye.local`);
                } else if (step === 1 && code === 250) {
                    step++;
                    send(`MAIL FROM:<verify@verifeye.local>`);
                } else if (step === 2 && code === 250) {
                    step++;
                    send(`RCPT TO:<${email}>`);
                } else if (step === 3 && (code === 250 || code === 251)) {
                    // 250 OK or 251 User not local; will forward
                    deliverable = true;
                    reason = '250 OK - Verified';
                    step++;
                    send('QUIT');
                } else if (step === 4 && code === 221) {
                    socket.end();
                }
            }
        });

        socket.on('timeout', () => {
            logs.push('Error: Connection timed out.');
            socket.destroy();
            resolve({ deliverable, reason: 'SMTP Timeout', logs });
        });

        socket.on('error', (err) => {
            logs.push(`Error: ${err.message}`);
            // Don't destroy immediately if it's just a read error, but for connection errors verify fails.
            resolve({ deliverable, reason: 'Connection Refused/Error', logs });
        });

        socket.on('end', () => {
            logs.push('Connection closed.');
            resolve({ deliverable, reason, logs });
        });
    });
};

app.post('/verify', async (req, res) => {
    const { email } = req.body;
    
    if (!email || !email.includes('@')) {
        return res.status(400).json({ 
            deliverable: false, 
            reason: 'Invalid Email Syntax', 
            logs: ['Format check failed.'] 
        });
    }

    const domain = email.split('@')[1];
    const logs = [`Starting verification for: ${email}`];

    logs.push(`Resolving DNS MX for ${domain}...`);
    
    try {
        const mxRecords = await resolveMx(domain);
        
        if (mxRecords.length === 0) {
            logs.push('No MX records found.');
            return res.json({ 
                deliverable: false, 
                reason: 'No MX Records',
                logs 
            });
        }

        // Try up to 2 MX records if the first one fails connection
        let result = { deliverable: false, reason: 'Check Failed', logs: [] };
        
        for (let i = 0; i < Math.min(mxRecords.length, 2); i++) {
             const mx = mxRecords[i];
             if (i > 0) logs.push('Retrying with next MX record...');
             
             const attemptLogs = [];
             const smtpResult = await checkSmtp(mx, email);
             
             // Append logs
             logs.push(...smtpResult.logs);
             
             if (smtpResult.deliverable) {
                 result = smtpResult;
                 break; // Success
             }
             
             // If we got a hard bounce (550), don't retry other MXs, the user definitely doesn't exist
             if (smtpResult.reason.includes('550')) {
                 result = smtpResult;
                 break;
             }
             
             // If connection timeout or refused, we try the next MX
             result = smtpResult;
        }

        res.json({
            deliverable: result.deliverable,
            reason: result.reason,
            logs: logs
        });

    } catch (error) {
        console.error("Backend Error:", error);
        res.status(500).json({ 
            deliverable: false, 
            reason: 'Internal Server Error', 
            logs: [...logs, `Exception: ${error.message}`] 
        });
    }
});

app.listen(PORT, () => {
    console.log(`VerifEye Backend running on http://localhost:${PORT}`);
    console.log(`- Endpoint: POST /verify`);
    console.log(`- Native DNS & Net modules ready.`);
});
