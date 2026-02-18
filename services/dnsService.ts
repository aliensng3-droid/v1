
import { getSMTPConfig } from '../store/smtpConfig';

export interface VerificationResult {
    deliverable: boolean;
    reason: string;
    logs: string[];
}

export const verifyEmailProtocol = async (email: string): Promise<VerificationResult> => {
    const controller = new AbortController();
    // 20 second client-side timeout to allow for backend socket timeout (15s) + overhead
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    const smtpConfig = getSMTPConfig();

    try {
        // Calls the Vite middleware configured at /api/verify
        const response = await fetch('/api/verify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ 
                email,
                smtpConfig // Pass the credentials to the backend
            }),
            signal: controller.signal
        });

        if (!response.ok) {
            const text = await response.text();
            throw new Error(`Verification failed (${response.status}): ${text}`);
        }

        return await response.json();
    } catch (error: any) {
        let errorMsg = error.message;
        if (error.name === 'AbortError') {
            errorMsg = 'Client Request Timed Out';
        }
        
        return {
            deliverable: false,
            reason: `System Error`,
            logs: [
                `Error communicating with internal verifier: ${errorMsg}`,
                'Ensure the dev server is running correctly.'
            ]
        };
    } finally {
        clearTimeout(timeoutId);
    }
};
