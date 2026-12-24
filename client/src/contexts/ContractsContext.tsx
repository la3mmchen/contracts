import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Contract } from '@/types/contract';
import { smartApi } from '@/services/smartApi';
import { toast } from '@/hooks/use-toast';
import { migrateContract, needsMigration } from '@/lib/contractMigration';

type ContractInput = Omit<Contract, 'id' | 'createdAt' | 'updatedAt'>;

interface ContractsContextValue {
  contracts: Contract[];
  loading: boolean;
  refresh: () => Promise<void>;
  addContract: (contract: ContractInput) => Promise<{ contract: Contract; created: boolean }>;
  updateContract: (id: string, updates: Partial<Contract>) => Promise<void>;
  deleteContract: (id: string) => Promise<void>;
  exportContracts: () => void;
  importContracts: (file: File) => void;
}

const ContractsContext = createContext<ContractsContextValue | null>(null);

export const ContractsProvider = ({ children }: { children: ReactNode }) => {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  // Counts local writes, so a slow reload cannot overwrite a newer change.
  const writes = useRef(0);

  const loadContracts = useCallback(async () => {
    const writesAtStart = writes.current;
    try {
      const data = await smartApi.getContracts();
      
      // Migrate legacy contracts if needed and save them back to the API
      const migratedContracts = [];
      const contractsToUpdate = [];
      
      for (const contract of data) {
        if (needsMigration(contract)) {
          const result = migrateContract(contract);
          if (result.wasMigrated) {
            contractsToUpdate.push(result.contract);
          }
          migratedContracts.push(result.contract);
        } else {
          migratedContracts.push(contract);
        }
      }
      
      // Save migrated contracts back to the API
      if (contractsToUpdate.length > 0) {
        for (const contract of contractsToUpdate) {
          try {
            const { id, createdAt, updatedAt, ...updateData } = contract;
            // Create a clean update data object without legacy fields
            const cleanUpdateData = { ...updateData };
            // Explicitly mark legacy fields for removal by setting them to null
            (cleanUpdateData as Record<string, unknown>).paymentInfo = null;
            
            await smartApi.updateContract(id, cleanUpdateData);
          } catch (updateError) {
            console.error(`Failed to save migrated contract ${contract.contractId}:`, updateError);
          }
        }
      }
      
      if (writes.current === writesAtStart) setContracts(migratedContracts);
    } catch (error) {
      console.error('Error loading contracts:', error);
      toast({
        title: "Error loading contracts",
        description: "There was an issue loading your contracts from the server.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  const addContract = async (contract: ContractInput) => {
    try {
      const result = await smartApi.createContract(contract);
      writes.current++;
      
      if (result.created) {
        // New contract was created
        setContracts(prev => [...prev, result.contract]);
        toast({
          title: "Contract added",
          description: `${contract.name} has been added successfully.`,
        });
      } else {
        // Contract already existed
        toast({
          title: "Contract ID already exists",
          description: `A contract with ID "${contract.contractId}" already exists. Please use a different contract ID.`,
          variant: "default",
        });
      }
      
      return result;
    } catch (error) {
      console.error('Error adding contract:', error);
      toast({
        title: "Error adding contract",
        description: "There was an issue adding your contract.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const updateContract = async (id: string, updates: Partial<Contract>) => {
      try {
        const updatedContract = await smartApi.updateContract(id, updates);
      writes.current++;

        setContracts(prev => prev.map(contract =>
          contract.id === id ? updatedContract : contract
        ));

        toast({
          title: "Contract updated",
          description: "Contract has been updated successfully.",
        });
      } catch (error) {
        console.error('Error updating contract:', error);
        toast({
          title: "Error updating contract",
          description: "There was an issue updating your contract.",
          variant: "destructive",
        });
        throw error;
      }
    };

  const deleteContract = async (id: string) => {
    try {
      const contractToDelete = contracts.find(c => c.id === id);
      await smartApi.deleteContract(id);
      writes.current++;
      setContracts(prev => prev.filter(contract => contract.id !== id));
      
      toast({
        title: "Contract deleted",
        description: `${contractToDelete?.name || 'Contract'} has been deleted.`,
      });
    } catch (error) {
      console.error('Error deleting contract:', error);
      toast({
        title: "Error deleting contract",
        description: "There was an issue deleting your contract.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const exportContracts = async () => {
    try {
      const dataStr = JSON.stringify(contracts, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      
      const link = document.createElement('a');
      link.href = URL.createObjectURL(dataBlob);
      link.download = `contracts-${new Date().toISOString().split('T')[0]}.json`;
      link.click();
      
      toast({
        title: "Export successful",
        description: `${contracts.length} contracts have been exported.`,
      });
    } catch (error) {
      console.error('Error exporting contracts:', error);
      toast({
        title: "Export failed",
        description: "There was an issue exporting your contracts.",
        variant: "destructive",
      });
    }
  };

  const importContracts = async (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const importedContracts = JSON.parse(content);
        
        if (!Array.isArray(importedContracts)) {
          throw new Error('Invalid file format');
        }
        
        // Migrate imported contracts if needed
        const migratedContracts = importedContracts.map((contract: Contract) => {
          if (needsMigration(contract)) {
            const result = migrateContract(contract);
            if (result.wasMigrated) {
              console.log(`Migrated imported contract ${contract.contractId}:`, result.migrationNotes);
            }
            return result.contract;
          }
          return contract;
        });
        
        // Import contracts one by one
        for (const contract of migratedContracts) {
          const { id, createdAt, updatedAt, ...contractData } = contract;
          await smartApi.createContract(contractData);
        }
        
        // Reload contracts
        await loadContracts();
        
        toast({
          title: "Import successful",
          description: `${importedContracts.length} contracts have been imported successfully.`,
        });
      } catch (error) {
        console.error('Error importing contracts:', error);
        toast({
          title: "Import failed",
          description: "The file format is invalid or corrupted.",
          variant: "destructive",
        });
      }
    };
    reader.readAsText(file);
  };

  return (
    <ContractsContext.Provider
      value={{
        contracts,
        loading,
        refresh: loadContracts,
        addContract,
        updateContract,
        deleteContract,
        exportContracts,
        importContracts,
      }}
    >
      {children}
    </ContractsContext.Provider>
  );
};

export const useContracts = (): ContractsContextValue => {
  const context = useContext(ContractsContext);
  if (!context) throw new Error('useContracts must be used within ContractsProvider');
  return context;
};
