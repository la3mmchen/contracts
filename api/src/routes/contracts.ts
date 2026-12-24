import { Router, Request, Response } from 'express';
import { contractService } from '../services/contractService';
import { CreateContractRequest, UpdateContractRequest } from '../types/contract';
import { Contract } from '../types/contract';
import { documentLinksSchema } from './documentLinks';

export const contractRoutes = Router();

// GET /api/contracts - Get all contracts
contractRoutes.get('/', async (req: Request, res: Response) => {
  try {
    const { search, status } = req.query;
    
    let contracts;
    if (search && typeof search === 'string') {
      contracts = await contractService.searchContracts(search);
    } else if (status && typeof status === 'string') {
      contracts = await contractService.getContractsByStatus(status as any);
    } else {
      contracts = await contractService.getAllContracts();
    }
    
    res.json(contracts);
  } catch (error) {
    console.error('Error fetching contracts:', error);
    res.status(500).json({ error: 'Failed to fetch contracts' });
  }
});

// GET /api/contracts/:id - Get contract by ID
contractRoutes.get('/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const contract = await contractService.getContractById(id);
    
    if (!contract) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    
    res.json(contract);
  } catch (error) {
    console.error('Error fetching contract:', error);
    res.status(500).json({ error: 'Failed to fetch contract' });
  }
});

// POST /api/contracts - Create new contract
contractRoutes.post('/', async (req: Request, res: Response) => {
  try {
    const contractData: CreateContractRequest = req.body;
    
    // Basic validation
    if (!contractData.name || !contractData.contractId) {
      return res.status(400).json({ error: 'Name and contract ID are required' });
    }
    
    // For non-draft contracts, require additional fields
    if (!contractData.draft) {
      if (!contractData.company) {
        return res.status(400).json({ error: 'Company is required for non-draft contracts' });
      }
      if (!contractData.startDate) {
        return res.status(400).json({ error: 'Start date is required for non-draft contracts' });
      }
      if (!contractData.currency) {
        return res.status(400).json({ error: 'Currency is required for non-draft contracts' });
      }
      if (!contractData.frequency) {
        return res.status(400).json({ error: 'Frequency is required for non-draft contracts' });
      }
      if (!contractData.status) {
        return res.status(400).json({ error: 'Status is required for non-draft contracts' });
      }
      if (!contractData.category) {
        return res.status(400).json({ error: 'Category is required for non-draft contracts' });
      }
      if (!contractData.contactInfo) {
        return res.status(400).json({ error: 'Contact info is required for non-draft contracts' });
      }
    }
    
    // Links are only sent when restoring a backup; check them before storing.
    if (contractData.documents !== undefined) {
      const documents = documentLinksSchema.safeParse(contractData.documents);
      if (!documents.success) {
        return res.status(400).json({ error: 'Invalid documents' });
      }
      contractData.documents = documents.data;
    }
    
    const result = await contractService.createContract(contractData);
    
    // Return the full result object that the frontend expects
    if (result.created) {
      res.status(201).json(result);
    } else {
      res.status(200).json(result);
    }
  } catch (error) {
    console.error('Error creating contract:', error);
    res.status(500).json({ error: 'Failed to create contract' });
  }
});

// PUT /api/contracts/:id - Update contract
contractRoutes.put('/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    // Links have their own endpoints. Ignoring them here keeps a form that was
    // opened earlier from overwriting links added in the meantime.
    // The id names the file, so it only ever comes from the URL.
    const { documents: _documents, id: _id, ...updateData } = req.body as Partial<Contract>;
    
    const updatedContract = await contractService.updateContract(id, updateData);
    
    if (!updatedContract) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    res.json(updatedContract);
  } catch (error) {
    console.error('Error updating contract:', error);
    res.status(500).json({ error: 'Failed to update contract' });
  }
});

// DELETE /api/contracts/:id - Delete contract
contractRoutes.delete('/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const deleted = await contractService.deleteContract(id);
    
    if (!deleted) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    
    res.status(204).send();
  } catch (error) {
    console.error('Error deleting contract:', error);
    res.status(500).json({ error: 'Failed to delete contract' });
  }
});

// GET /api/contracts/info/data - Get data storage info
contractRoutes.get('/info/data', async (req: Request, res: Response) => {
  try {
    const info = await contractService.getDataInfo();
    res.json(info);
  } catch (error) {
    console.error('Error getting data info:', error);
    res.status(500).json({ error: 'Failed to get data info' });
  }
});

// GET /api/contracts/info/stats - Get file statistics
contractRoutes.get('/info/stats', async (req: Request, res: Response) => {
  try {
    const stats = await contractService.getContractStats();
    res.json(stats);
  } catch (error) {
    console.error('Error getting file stats:', error);
    res.status(500).json({ error: 'Failed to get file stats' });
  }
});

// GET /api/contracts/export/markdown - Export contracts to Markdown (ZIP with individual files)
contractRoutes.get('/export/markdown', async (req: Request, res: Response) => {
  try {
    const { search, status } = req.query;
    
    let contracts;
    if (search && typeof search === 'string') {
      contracts = await contractService.searchContracts(search);
    } else if (status && typeof status === 'string') {
      contracts = await contractService.getContractsByStatus(status as any);
    } else {
      contracts = await contractService.getAllContracts();
    }
    
    // Export each contract to a separate markdown file
    const exportResults = await contractService.exportContractsToSeparateFiles(contracts);
    
    // Create a zip file containing all individual markdown files
    const zipBuffer = await contractService.createExportZip(exportResults);
    
    // Set headers for zip file download
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="contracts-export-${new Date().toISOString().split('T')[0]}.zip"`);
    
    res.send(zipBuffer);
  } catch (error) {
    console.error('Error exporting contracts to markdown:', error);
    res.status(500).json({ error: 'Failed to export contracts' });
  }
});

// GET /api/contracts/export/markdown/individual - Export each contract as separate markdown file
contractRoutes.get('/export/markdown/individual', async (req: Request, res: Response) => {
  try {
    const { search, status } = req.query;
    
    let contracts;
    if (search && typeof search === 'string') {
      contracts = await contractService.searchContracts(search);
    } else if (status && typeof status === 'string') {
      contracts = await contractService.getContractsByStatus(status as any);
    } else {
      contracts = await contractService.getAllContracts();
    }
    
    // Export each contract to a separate markdown file
    const exportResults = await contractService.exportContractsToSeparateFiles(contracts);
    
    // Return the list of available files and their content
    res.json({
      totalContracts: contracts.length,
      exportDate: new Date().toISOString(),
      files: exportResults.map(result => ({
        filename: result.filename,
        contractId: result.filename.replace('.md', ''),
        size: result.content.length
      })),
      message: `Successfully exported ${contracts.length} contracts as individual markdown files`
    });
  } catch (error) {
    console.error('Error exporting contracts to individual markdown files:', error);
    res.status(500).json({ error: 'Failed to export contracts' });
  }
});

// GET /api/contracts/export/json - Export contracts as JSON backup
contractRoutes.get('/export/json', async (req: Request, res: Response) => {
  try {
    const { search, status, category, frequency } = req.query;
    
    let contracts;
    if (search && typeof search === 'string') {
      contracts = await contractService.searchContracts(search);
    } else if (status && typeof status === 'string') {
      contracts = await contractService.getContractsByStatus(status as any);
    } else {
      contracts = await contractService.getAllContracts();
    }
    
    // Additional filtering if provided
    if (category && typeof category === 'string') {
      contracts = contracts.filter(c => c.category === category);
    }
    
    if (frequency && typeof frequency === 'string') {
      contracts = contracts.filter(c => c.frequency === frequency);
    }
    
    // Create backup metadata
    const backupData = {
      metadata: {
        exportType: 'json-backup',
        exportDate: new Date().toISOString(),
        totalContracts: contracts.length,
        filters: {
          search: search || null,
          status: status || null,
          category: category || null,
          frequency: frequency || null
        },
        version: '1.0.0',
        description: 'Contracts backup for restoration purposes'
      },
      contracts: contracts
    };
    
    // Set headers for JSON file download
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const filename = `contracts-backup-${timestamp}.json`;
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    res.json(backupData);
  } catch (error) {
    console.error('Error exporting contracts to JSON:', error);
    res.status(500).json({ error: 'Failed to export contracts to JSON' });
  }
});

// GET /api/contracts/:id/export/markdown - Export single contract to Markdown
contractRoutes.get('/:id/export/markdown', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const contract = await contractService.getContractById(id);
    
    if (!contract) {
      return res.status(404).json({ error: 'Contract not found' });
    }
    
    // Generate markdown for the single contract
    const markdown = contractService.generateSingleContractMarkdown(contract);
    
    // Set headers for markdown file download
    const filename = `${contract.contractId}.md`;
    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    res.send(markdown);
  } catch (error) {
    console.error('Error exporting contract to markdown:', error);
    res.status(500).json({ error: 'Failed to export contract' });
  }
});

// POST /api/contracts/cleanup/notes-history - Cleanup notes history for all contracts
contractRoutes.post('/cleanup/notes-history', async (req: Request, res: Response) => {
  try {
    const { maxEntries = 10 } = req.body;
    
    // Validate maxEntries parameter
    const maxEntriesNum = parseInt(maxEntries as string);
    if (isNaN(maxEntriesNum) || maxEntriesNum < 1 || maxEntriesNum < 100) {
      return res.status(400).json({ 
        error: 'maxEntries must be a number between 1 and 100' 
      });
    }
    
    const result = await contractService.cleanupNotesHistory(maxEntriesNum);
    
    res.json({
      message: `Successfully cleaned up notes history for ${result.contractsUpdated} contracts`,
      ...result,
      maxEntries: maxEntriesNum
    });
  } catch (error) {
    console.error('Error cleaning up notes history:', error);
    res.status(500).json({ error: 'Failed to cleanup notes history' });
  }
});

// GET /api/contracts/stats/notes-history - Get notes history statistics
contractRoutes.get('/stats/notes-history', async (req: Request, res: Response) => {
  try {
    const contracts = await contractService.getAllContracts();
    
    let totalNotesEntries = 0;
    let contractsWithNotesHistory = 0;
    let maxEntriesInContract = 0;
    let contractsExceedingLimit = 0;
    const limit = 10; // Current limit
    
    for (const contract of contracts) {
      if (contract.notesHistory && contract.notesHistory.length > 0) {
        contractsWithNotesHistory++;
        totalNotesEntries += contract.notesHistory.length;
        
        if (contract.notesHistory.length > maxEntriesInContract) {
          maxEntriesInContract = contract.notesHistory.length;
        }
        
        if (contract.notesHistory.length > limit) {
          contractsExceedingLimit++;
        }
      }
    }
    
    res.json({
      totalContracts: contracts.length,
      contractsWithNotesHistory,
      totalNotesEntries,
      maxEntriesInContract,
      contractsExceedingLimit,
      currentLimit: limit,
      averageEntriesPerContract: contractsWithNotesHistory > 0 
        ? Math.round(totalNotesEntries / contractsWithNotesHistory * 100) / 100 
        : 0
    });
  } catch (error) {
    console.error('Error getting notes history statistics:', error);
    res.status(500).json({ error: 'Failed to get notes history statistics' });
  }
});



 