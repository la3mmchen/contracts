import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import JSZip from 'jszip';
import { Contract, CreateContractRequest, DocumentLink, DocumentLinkSource, DocumentRole, UpdateContractRequest } from '../types/contract';

class ContractService {
  private dataDir: string;
  private contractsDir: string;
  // Tail of the pending writes per contract, see withLock().
  private locks: Map<string, Promise<unknown>> = new Map();

  constructor() {
    // Get data directory from environment variable, default to ./data
    this.dataDir = process.env.CONTRACTS_DATA_DIR || path.join(process.cwd(), 'data');
    this.contractsDir = path.join(this.dataDir, 'contracts');
    this.ensureDataDirectory();
  }

  private async ensureDataDirectory(): Promise<void> {
    try {
      await fs.access(this.contractsDir);
    } catch {
      await fs.mkdir(this.contractsDir, { recursive: true });
    }
  }

  // Run read-modify-write operations on one contract after each other, so a
  // background job and a user edit cannot overwrite each other's changes.
  private async withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const run = previous.then(fn, fn);
    this.locks.set(id, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(id) === run) this.locks.delete(id);
    }
  }

  // Every file access goes through here. Accepts any plain file name, not only
  // UUIDs, so files that were added by hand stay reachable.
  private getContractFilePath(id: string): string {
    if (typeof id !== 'string' || !/^[^./\\\0][^/\\\0]{0,199}$/.test(id)) {
      throw new Error('Invalid contract id');
    }
    return path.join(this.contractsDir, `${id}.json`);
  }

  // Strip fields from removed features so stale data in existing files is not
  // surfaced in responses/exports and is not re-persisted on save. Drops the
  // discontinued `priceChanges` field and the payment-date tracking fields
  // (`payDate`, legacy `paymentInfo`).
  private stripLegacyFields(contract: any): Contract {
    if (contract && typeof contract === 'object') {
      delete contract.priceChanges;
      delete contract.payDate;
      delete contract.paymentInfo;
    }
    return contract as Contract;
  }

  private async loadContractFromFile(id: string): Promise<Contract | null> {
    try {
      const filePath = this.getContractFilePath(id);
      const data = await fs.readFile(filePath, 'utf-8');
      return this.stripLegacyFields(JSON.parse(data));
    } catch (error) {
      return null;
    }
  }

  private async saveContractToFile(contract: Contract): Promise<void> {
    await this.ensureDataDirectory();
    const filePath = this.getContractFilePath(contract.id);
    
    const jsonData = JSON.stringify(this.stripLegacyFields(contract), null, 2);
    
    // Write to a temp file first: a crash mid-write must not truncate the contract.
    const tempPath = `${filePath}.tmp`;
    await fs.writeFile(tempPath, jsonData);
    await fs.rename(tempPath, filePath);
  }

  private async deleteContractFile(id: string): Promise<void> {
    try {
      const filePath = this.getContractFilePath(id);
      await fs.unlink(filePath);
    } catch (error) {
      // File doesn't exist, that's fine
    }
  }

  private async getAllContractFiles(): Promise<string[]> {
    try {
      await this.ensureDataDirectory();
      const files = await fs.readdir(this.contractsDir);
      return files.filter(file => file.endsWith('.json'));
    } catch (error) {
      return [];
    }
  }

  async getAllContracts(): Promise<Contract[]> {
    try {
      const files = await this.getAllContractFiles();
      const contracts: Contract[] = [];

      for (const file of files) {
        try {
          const filePath = path.join(this.contractsDir, file);
          const data = await fs.readFile(filePath, 'utf-8');
          const contract = this.stripLegacyFields(JSON.parse(data));
          contracts.push(contract);
        } catch (error) {
          // Contract file could not be loaded, skipping
        }
      }

      // Sort by pinned status first, then by creation date (newest first)
      return contracts.sort((a, b) => {
        // Pinned contracts always come first
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        
        // If both have same pinned status, sort by creation date
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    } catch (error) {
      console.error('Error loading contracts:', error);
      return [];
    }
  }

  async getContractById(id: string): Promise<Contract | null> {
    return await this.loadContractFromFile(id);
  }

  async createContract(data: CreateContractRequest): Promise<{ contract: Contract; created: boolean }> {
    // Check for existing contract with same contract ID
    const existingContracts = await this.getAllContracts();
    const existingContractById = existingContracts.find(
      contract => contract.contractId === data.contractId
    );

    if (existingContractById) {
      return { contract: existingContractById, created: false };
    }

    // Check for duplicate name + company combination (for all contracts)
    if (data.company) {
      const existingContract = existingContracts.find(
        contract => contract.name === data.name && contract.company === data.company
      );

      if (existingContract) {
        return { contract: existingContract, created: false };
      }
    }

    const now = new Date().toISOString();
    
    // Provide default values for required fields if they're missing
    const contract: Contract = {
      id: uuidv4(),
      contractId: data.contractId,
      reference: data.reference,
      name: data.name,
      company: data.company || 'Unknown Company',
      description: data.description,
      startDate: data.startDate || now,
      endDate: data.endDate,
      amount: data.amount || 0,
      currency: data.currency || 'EUR',
      frequency: data.frequency || 'monthly',
      status: data.status || 'active',
      category: data.category || 'other',
      contactInfo: data.contactInfo || {},
      notes: data.notes,
      notesHistory: data.notesHistory,
      familyMember: data.familyMember,
      tags: data.tags,
      needsMoreInfo: data.needsMoreInfo,
      pinned: data.pinned,
      draft: data.draft,
      optimizable: data.optimizable,
      customFields: data.customFields,
      attachments: [],
      documentLink: data.documentLink,
      paperlessTag: data.paperlessTag,
      paperlessCorrespondent: data.paperlessCorrespondent,
      connections: data.connections,
      documents: data.documents,
      direction: data.direction,
      needs: data.needs,
      coveredPersons: data.coveredPersons,
      terms: data.terms,
      createdAt: now,
      updatedAt: now,
    };

    await this.saveContractToFile(contract);
    return { contract, created: true };
  }

  async updateContract(id: string, data: Partial<Contract>): Promise<Contract | null> {
    return this.withLock(id, () => this.applyUpdate(id, data));
  }

  /**
   * Link a Paperless document to a contract, or change the role of an existing
   * link. Leaves `updatedAt` alone, so a bulk run does not reorder the list.
   * Returns null if the contract does not exist.
   */
  async linkDocument(
    id: string,
    documentId: number,
    role: DocumentRole,
    source: DocumentLinkSource
  ): Promise<{ link: DocumentLink; created: boolean } | null> {
    return this.withLock(id, async () => {
      const contract = await this.loadContractFromFile(id);
      if (!contract) return null;

      const documents = contract.documents ?? [];
      const existing = documents.find((link) => link.documentId === documentId);
      const link: DocumentLink = {
        documentId,
        role,
        source,
        linkedAt: existing?.linkedAt ?? new Date().toISOString(),
      };
      contract.documents = existing
        ? documents.map((entry) => (entry === existing ? link : entry))
        : [...documents, link];

      await this.saveContractToFile(contract);
      return { link, created: !existing };
    });
  }

  /** Remove a document link. Returns false if the contract or link does not exist. */
  async unlinkDocument(id: string, documentId: number): Promise<boolean> {
    return this.withLock(id, async () => {
      const contract = await this.loadContractFromFile(id);
      const documents = contract?.documents ?? [];
      if (!contract || !documents.some((link) => link.documentId === documentId)) return false;

      contract.documents = documents.filter((link) => link.documentId !== documentId);
      await this.saveContractToFile(contract);
      return true;
    });
  }

  /** Store what kind of contract it is. Leaves `updatedAt` alone, like links. */
  async classify(
    id: string,
    changes: Pick<Contract, 'needs' | 'coveredPersons' | 'direction'>
  ): Promise<Contract | null> {
    return this.withLock(id, async () => {
      const contract = await this.loadContractFromFile(id);
      if (!contract) return null;
      const updated = { ...contract, ...changes };
      await this.saveContractToFile(updated);
      return updated;
    });
  }

  private async applyUpdate(id: string, data: Partial<Contract>): Promise<Contract | null> {
    const existingContract = await this.loadContractFromFile(id);
    if (!existingContract) {
      return null;
    }

    // Check if this is only a notes update
    const isOnlyNotesUpdate = Object.keys(data).length === 1 && data.notes !== undefined;
    
    // Track notes changes with timestamp if notes are being updated
    let notesHistory = existingContract.notesHistory || [];
    if (data.notes !== undefined && data.notes !== existingContract.notes) {
      const notesEntry = {
        timestamp: new Date().toISOString(),
        notes: data.notes
      };
      notesHistory = [...notesHistory, notesEntry];
      
      // Limit notes history to the 10 most recent entries
      if (notesHistory.length > 10) {
        notesHistory = notesHistory.slice(-10);
      }
    }

    const updatedContract = {
      ...existingContract,
      ...data,
      id,
      notesHistory,
      // Only update updatedAt if this is NOT just a notes update
      updatedAt: isOnlyNotesUpdate ? existingContract.updatedAt : new Date().toISOString(),
    };

    // Remove fields that are explicitly set to null (for migration cleanup)
    Object.keys(updatedContract).forEach(key => {
      if (updatedContract[key as keyof Contract] === null) {
        delete updatedContract[key as keyof Contract];
      }
    });

    await this.saveContractToFile(updatedContract);
    
    return updatedContract;
  }

  async deleteContract(id: string): Promise<boolean> {
    return this.withLock(id, () => this.applyDelete(id));
  }

  private async applyDelete(id: string): Promise<boolean> {
    const existingContract = await this.loadContractFromFile(id);
    if (!existingContract) {
      return false;
    }

    await this.deleteContractFile(id);
    return true;
  }

  async searchContracts(query: string): Promise<Contract[]> {
    const contracts = await this.getAllContracts();
    
    const searchTerm = query.toLowerCase();
    return contracts.filter(contract => 
      contract.name.toLowerCase().includes(searchTerm) ||
      (contract.company && contract.company.toLowerCase().includes(searchTerm)) ||
      contract.contractId.toLowerCase().includes(searchTerm) ||
      (contract.reference && contract.reference.toLowerCase().includes(searchTerm)) ||
      (contract.description && contract.description.toLowerCase().includes(searchTerm)) ||
      (contract.familyMember && contract.familyMember.toLowerCase().includes(searchTerm)) ||
      (contract.tags && contract.tags.some(tag => tag.toLowerCase().includes(searchTerm))) ||
      (contract.notes && contract.notes.toLowerCase().includes(searchTerm)) ||
      (contract.customFields && Object.values(contract.customFields).some(value => 
        typeof value === 'string' && value.toLowerCase().includes(searchTerm)
      )) ||
      (contract.documentLink && contract.documentLink.toLowerCase().includes(searchTerm))
    );
  }

  async getContractsByStatus(status: Contract['status']): Promise<Contract[]> {
    const contracts = await this.getAllContracts();
    return contracts.filter(contract => contract.status === status);
  }

  async getDataInfo(): Promise<{ dataDir: string; contractsDir: string; contractCount: number; fileStructure: string }> {
    const contracts = await this.getAllContracts();
    const files = await this.getAllContractFiles();
    
    return {
      dataDir: this.dataDir,
      contractsDir: this.contractsDir,
      contractCount: contracts.length,
      fileStructure: `Individual JSON files (${files.length} files)`
    };
  }



  async getContractStats(): Promise<{ totalFiles: number; totalSize: number; averageSize: number }> {
    const files = await this.getAllContractFiles();
    let totalSize = 0;
    let fileCount = 0;

    for (const file of files) {
      try {
        const filePath = path.join(this.contractsDir, file);
        const stats = await fs.stat(filePath);
        totalSize += stats.size;
        fileCount++;
              } catch (error) {
          // File stats could not be retrieved, skipping
        }
    }

    return {
      totalFiles: fileCount,
      totalSize,
      averageSize: fileCount > 0 ? Math.round(totalSize / fileCount) : 0
    };
  }

  async cleanupNotesHistory(maxEntries: number = 10): Promise<{ contractsUpdated: number; totalEntriesRemoved: number }> {
    const contracts = await this.getAllContracts();
    let contractsUpdated = 0;
    let totalEntriesRemoved = 0;

    for (const contract of contracts) {
      if (contract.notesHistory && contract.notesHistory.length > maxEntries) {
        const originalLength = contract.notesHistory.length;
        const cleanedHistory = contract.notesHistory.slice(-maxEntries);
        
        await this.updateContract(contract.id, { notesHistory: cleanedHistory });
        
        contractsUpdated++;
        totalEntriesRemoved += (originalLength - maxEntries);
      }
    }

    return { contractsUpdated, totalEntriesRemoved };
  }



  async exportContractsToSeparateFiles(contracts: Contract[]): Promise<Array<{ filename: string; content: string }>> {
    const exportResults: Array<{ filename: string; content: string }> = [];
    
    for (const contract of contracts) {
      const markdown = this.generateSingleContractMarkdown(contract);
      const filename = `${contract.contractId}.md`;
      exportResults.push({ filename, content: markdown });
    }
    
    return exportResults;
  }

  public generateSingleContractMarkdown(contract: Contract): string {
    const now = new Date();
    const date = now.toLocaleDateString();
    const time = now.toLocaleTimeString();

    let markdown = `# ${contract.name}\n\n`;
    markdown += `**Generated:** ${date} at ${time}\n\n`;
    markdown += `---\n\n`;
    
    markdown += `**Contract ID:** ${contract.contractId}\n\n`;
    if (contract.reference) {
      markdown += `**Reference:** ${contract.reference}\n\n`;
    }
    markdown += `**Company:** ${contract.company}\n\n`;
    markdown += `**Status:** ${contract.status}\n\n`;
    markdown += `**Category:** ${contract.category}\n\n`;
    markdown += `**Amount:** ${contract.currency} ${(contract.amount ?? 0).toFixed(2)}\n\n`;
    markdown += `**Frequency:** ${contract.frequency}\n\n`;
    markdown += `**Start Date:** ${contract.startDate}\n\n`;
    
    if (contract.endDate) {
      markdown += `**End Date:** ${contract.endDate}\n\n`;
    }
    
    
    if (contract.description) {
      markdown += `**Description:** ${contract.description}\n\n`;
    }

    if (contract.contactInfo) {
      markdown += `**Contact Information:**\n`;
      if (contract.contactInfo.email) {
        markdown += `- Email: ${contract.contactInfo.email}\n`;
      }
      if (contract.contactInfo.phone) {
        markdown += `- Phone: ${contract.contactInfo.phone}\n`;
      }
      if (contract.contactInfo.website) {
        markdown += `- Website: ${contract.contactInfo.website}\n`;
      }
      if (contract.contactInfo.address) {
        markdown += `- Address: ${contract.contactInfo.address}\n`;
      }
      if (contract.contactInfo.contactPerson) {
        markdown += `- Contact Person: ${contract.contactInfo.contactPerson}\n`;
      }
      markdown += `\n`;
    }

    if (contract.tags && contract.tags.length > 0) {
      markdown += `**Tags:** ${contract.tags.join(', ')}\n\n`;
    }

    if (contract.notes) {
      markdown += `**Notes:** ${contract.notes}\n\n`;
    }

    if (contract.documentLink) {
      markdown += `**Document Link:** ${contract.documentLink}\n\n`;
    }

    markdown += `**Created:** ${contract.createdAt}\n\n`;
    markdown += `**Last Updated:** ${contract.updatedAt}\n\n`;

    return markdown;
  }

  async createExportZip(exportResults: Array<{ filename: string; content: string }>): Promise<Buffer> {
    const zip = new JSZip();
    
    // Add each contract as a separate markdown file
    for (const result of exportResults) {
      zip.file(result.filename, result.content);
    }
    
    // Add a README file with export information
    const readmeContent = `# Contracts Export

**Generated:** ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}
**Total Contracts:** ${exportResults.length}

## Files Included

${exportResults.map(result => `- \`${result.filename}\` - ${result.filename.replace('.md', '')}`).join('\n')}

## Usage

Each markdown file contains the complete information for one contract.
Open any .md file in your preferred markdown viewer or editor.

## Export Details

- Export Date: ${new Date().toISOString().split('T')[0]}
- Total Contracts: ${exportResults.length}
- Format: Individual Markdown Files
`;
    
    zip.file('README.md', readmeContent);
    
    // Generate the zip file as a buffer
    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
    return zipBuffer;
  }
}

export const contractService = new ContractService(); 