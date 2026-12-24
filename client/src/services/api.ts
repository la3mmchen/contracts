import { Contract, CreateContractRequest } from '../types/contract';
import { loadConfig } from './config';
import { notifyUnauthorized } from './authEvents';

let API_BASE = 'http://localhost:3001/api'; // Default fallback
let configLoaded = false;

// Initialize API base URL
loadConfig().then(config => {
  API_BASE = config.API_URL;
  configLoaded = true;
}).catch(() => {
  // Keep default if config fails to load
  configLoaded = true;
});

// Helper function to ensure config is loaded
const ensureConfigLoaded = async () => {
  if (!configLoaded) {
    try {
      const config = await loadConfig();
      API_BASE = config.API_URL;
    } catch (error) {
      console.warn('Failed to load config, using default API URL');
    }
    configLoaded = true;
  }
};

/**
 * Wrapper around fetch that always sends session credentials and surfaces
 * 401 responses to the auth layer (which shows the login screen).
 */
const apiFetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
  const response = await fetch(input, { ...init, credentials: 'include' });
  if (response.status === 401) {
    notifyUnauthorized();
    throw new Error('Authentication required');
  }
  return response;
};

/** An error answer from the server, with its status and its own message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Calls an endpoint below the API base and turns error answers into ApiError. */
export const apiRequest = async (path: string, init?: RequestInit): Promise<Response> => {
  await ensureConfigLoaded();
  const response = await apiFetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    const body: { error?: string } | null = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error || `The server answered with status ${response.status}`);
  }
  return response;
};

export const postJson = async <T>(path: string, body: unknown = {}): Promise<T> => {
  const response = await apiRequest(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.json();
};

export const api = {
  async checkApiHealth(): Promise<{ status: 'ok' | 'error'; message?: string; details?: unknown }> {
    await ensureConfigLoaded();
    try {
      const response = await fetch(`${API_BASE}/health`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      if (!response.ok) {
        return {
          status: 'error',
          message: `API responded with status ${response.status}`,
          details: { status: response.status, statusText: response.statusText }
        };
      }
      
      const data = await response.json();
      return {
        status: 'ok',
        message: 'API is healthy',
        details: data
      };
    } catch (error) {
      return {
        status: 'error',
        message: 'Failed to connect to API',
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  },

  async getContracts(search?: string, status?: string): Promise<Contract[]> {
    await ensureConfigLoaded();
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (status) params.append('status', status);
    
    const response = await apiFetch(`${API_BASE}/contracts?${params.toString()}`);
    if (!response.ok) throw new Error('Failed to fetch contracts');
    return response.json();
  },

  async getContract(id: string): Promise<Contract> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts/${id}`);
    if (!response.ok) throw new Error('Failed to fetch contract');
    return response.json();
  },

  async createContract(data: CreateContractRequest): Promise<{ contract: Contract; created: boolean }> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('Failed to create contract');
    return response.json();
  },

    async updateContract(id: string, data: Partial<Contract>): Promise<Contract> {
    await ensureConfigLoaded();

    const response = await apiFetch(`${API_BASE}/contracts/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API service: Response error:', errorText);
      throw new Error(`Failed to update contract: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();
    return result;
  },

  async deleteContract(id: string): Promise<void> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts/${id}`, {
      method: 'DELETE',
    });
    if (!response.ok) throw new Error('Failed to delete contract');
  },

  async getDataInfo(): Promise<{ dataDir: string; contractsDir: string; contractCount: number; fileStructure: string }> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts/info/data`);
    if (!response.ok) throw new Error('Failed to get data info');
    return response.json();
  },

  async getFileStats(): Promise<{ totalFiles: number; totalSize: number; averageSize: number }> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts/info/stats`);
    if (!response.ok) throw new Error('Failed to get file stats');
    return response.json();
  },

  async exportContracts(): Promise<Contract[]> {
    return await this.getContracts();
  },

  async exportContractToMarkdown(id: string): Promise<void> {
    await ensureConfigLoaded();
    const response = await apiFetch(`${API_BASE}/contracts/${id}/export/markdown`);
    if (!response.ok) throw new Error('Failed to export contract to markdown');
    
    // Create a blob and download it
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = response.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || 'contract.md';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },



  async importContracts(contracts: Contract[]): Promise<void> {
    // For import, we'll need to create each contract individually
    for (const contract of contracts) {
      const { id, createdAt, updatedAt, ...contractData } = contract;
      await this.createContract(contractData);
    }
  },
};
