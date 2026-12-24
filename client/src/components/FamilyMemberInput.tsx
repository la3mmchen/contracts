import React, { useState, useEffect, useRef } from 'react';
import { t } from '@/i18n';
import { Input } from '@/components/ui/input';
import { Contract } from '@/types/contract';

interface FamilyMemberInputProps {
  value: string;
  onChange: (value: string) => void;
  existingContracts: Contract[];
  placeholder?: string;
  id?: string;
}

export const FamilyMemberInput: React.FC<FamilyMemberInputProps> = ({
  value,
  onChange,
  existingContracts,
  id,
  placeholder = "e.g., Alex, Sarah, Mike, Emma, Dad"
}) => {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [filteredSuggestions, setFilteredSuggestions] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // Extract unique family members from existing contracts
  const existingFamilyMembers = React.useMemo(() => {
    const members = new Set<string>();
    existingContracts.forEach(contract => {
      if (contract.familyMember?.trim()) {
        members.add(contract.familyMember.trim());
      }
    });
    return Array.from(members).sort();
  }, [existingContracts]);

  // Filter suggestions based on input value
  useEffect(() => {
    if (!value.trim()) {
      setFilteredSuggestions(existingFamilyMembers);
    } else {
      const filtered = existingFamilyMembers.filter(member =>
        member.toLowerCase().includes(value.toLowerCase())
      );
      setFilteredSuggestions(filtered);
    }
  }, [value, existingFamilyMembers]);

  // Handle input change
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    onChange(newValue);
    setShowSuggestions(true);
  };

  // Handle suggestion selection
  const handleSuggestionClick = (suggestion: string) => {
    onChange(suggestion);
    setShowSuggestions(false);
    inputRef.current?.focus();
  };

  // Handle input focus
  const handleInputFocus = () => {
    setShowSuggestions(true);
  };

  // Handle input blur (with delay to allow clicking suggestions)
  const handleInputBlur = () => {
    setTimeout(() => setShowSuggestions(false), 150);
  };

  // Handle escape key
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target as Node) &&
        !inputRef.current?.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        id={id}
        value={value}
        onChange={handleInputChange}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="pr-8"
      />
      
      {/* Suggestions dropdown */}
      {showSuggestions && filteredSuggestions.length > 0 && (
        <div
          ref={suggestionsRef}
          className="absolute z-50 w-full mt-1 bg-popover text-popover-foreground border border-border rounded-md shadow-lg max-h-48 overflow-y-auto"
        >
          {filteredSuggestions.map((suggestion, index) => (
            <button
              key={index}
              type="button"
              className="w-full px-3 py-2 text-left text-sm hover:bg-accent focus:bg-accent focus:outline-none"
              onClick={() => handleSuggestionClick(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
      
      {/* No suggestions message */}
      {showSuggestions && filteredSuggestions.length === 0 && value.trim() && (
        <div
          ref={suggestionsRef}
          className="absolute z-50 w-full mt-1 bg-popover text-popover-foreground border border-border rounded-md shadow-lg px-3 py-2"
        >
          <span className="text-sm text-muted-foreground">
            {t.form.noPersonMatches(value)}
          </span>
        </div>
      )}
    </div>
  );
};
