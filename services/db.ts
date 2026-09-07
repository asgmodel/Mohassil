
import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DB_PATH, 'database.json');

if (!fs.existsSync(DB_PATH)) {
  fs.mkdirSync(DB_PATH);
}

interface UsageRecord {
  id: string;
  apiKey: string;
  endpoint: string;
  timestamp: number;
  tokens: {
    prompt: number;
    completion: number;
    total: number;
  };
  status: number;
  model: string;
}

interface ApiKeyRecord {
  key: string;
  name: string;
  plan: 'free' | 'pro' | 'enterprise';
  created: number;
  limit: number; // Token limit
}

interface DatabaseSchema {
  keys: ApiKeyRecord[];
  usage: UsageRecord[];
}

class DatabaseService {
  private data: DatabaseSchema;

  constructor() {
    this.data = this.load();
  }

  private load(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE)) {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
      }
    } catch (e) {
      console.error("Failed to load DB", e);
    }
    return { keys: [], usage: [] };
  }

  private save() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2));
    } catch (e) {
      console.error("Failed to save DB", e);
    }
  }

  // --- API Keys ---

  createKey(name: string, plan: 'free' | 'pro' | 'enterprise' = 'free'): ApiKeyRecord {
    const key = 'lahja_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    const newKey: ApiKeyRecord = {
      key,
      name,
      plan,
      created: Date.now(),
      limit: plan === 'free' ? 100000 : plan === 'pro' ? 1000000 : -1
    };
    this.data.keys.push(newKey);
    this.save();
    return newKey;
  }

  getKey(key: string): ApiKeyRecord | undefined {
    return this.data.keys.find(k => k.key === key);
  }

  getAllKeys(): ApiKeyRecord[] {
    return this.data.keys;
  }

  // --- Usage Tracking ---

  logUsage(record: Omit<UsageRecord, 'id'>) {
    const newRecord: UsageRecord = {
      ...record,
      id: Date.now().toString() + Math.random().toString(36).substring(2, 5)
    };
    this.data.usage.push(newRecord);
    // Keep only last 10000 records to prevent file bloat in this simple JSON DB
    if (this.data.usage.length > 10000) {
      this.data.usage = this.data.usage.slice(-10000);
    }
    this.save();
  }

  getUsageStats(apiKey?: string) {
    const records = apiKey ? this.data.usage.filter(u => u.apiKey === apiKey) : this.data.usage;
    
    const totalRequests = records.length;
    const totalTokens = records.reduce((sum, r) => sum + r.tokens.total, 0);
    const errors = records.filter(r => r.status >= 400).length;
    
    // Group by day for charts
    const history = records.reduce((acc, r) => {
      const date = new Date(r.timestamp).toLocaleDateString();
      if (!acc[date]) acc[date] = { requests: 0, tokens: 0, errors: 0 };
      acc[date].requests++;
      acc[date].tokens += r.tokens.total;
      if (r.status >= 400) acc[date].errors++;
      return acc;
    }, {} as Record<string, { requests: number, tokens: number, errors: number }>);

    return {
      totalRequests,
      totalTokens,
      errorRate: totalRequests > 0 ? (errors / totalRequests) : 0,
      history
    };
  }
  
  getRecentLogs(apiKey?: string, limit = 50) {
    const records = apiKey ? this.data.usage.filter(u => u.apiKey === apiKey) : this.data.usage;
    return records.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  }
}

export const db = new DatabaseService();
