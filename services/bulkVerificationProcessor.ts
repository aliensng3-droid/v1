
export interface QueueItem {
    id: string;
    email: string;
}

export type Processor = (id: string, email: string) => Promise<void>;
export type ProgressCallback = (percent: number) => void;

export class VerificationQueue {
    private queue: QueueItem[] = [];
    private totalItems: number = 0;
    private processedCount: number = 0;
    private isRunning: boolean = false;
    private shouldStop: boolean = false;
    
    constructor(
        private processor: Processor,
        private onProgress: ProgressCallback,
        private batchSize: number = 10
    ) {}

    public enqueue(items: QueueItem[]) {
        this.queue.push(...items);
        this.totalItems += items.length;
    }

    public stop() {
        this.shouldStop = true;
        console.log("Stopping verification worker...");
    }

    public async start() {
        if (this.isRunning) return;
        this.isRunning = true;
        this.shouldStop = false;
        
        console.log("Verification worker started");
        
        // Reset processed count if starting fresh queue, otherwise continue
        if (this.totalItems === 0) this.totalItems = this.queue.length;

        while (this.queue.length > 0 && !this.shouldStop) {
            const batch = this.queue.splice(0, this.batchSize);
            console.log(`Processing batch of ${batch.length} items...`);

            // Map batch to processor promises
            const promises = batch.map(item => this.processor(item.id, item.email));
            
            // Wait for all in batch to settle (success or fail)
            await Promise.allSettled(promises);
            
            this.processedCount += batch.length;
            
            // Calculate and emit progress
            const pct = this.totalItems > 0 
                ? Math.round((this.processedCount / this.totalItems) * 100) 
                : 0;
                
            this.onProgress(pct);
            
            console.log(`Batch completed. Progress: ${pct}%`);
            
            // Small delay to allow UI updates and event loop breathing room
            await new Promise(resolve => setTimeout(resolve, 50));
        }

        this.isRunning = false;
        this.totalItems = 0;
        this.processedCount = 0;
    }
}
