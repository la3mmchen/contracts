import { Check, Contrast, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { t } from '@/i18n';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useTheme } from '@/hooks/useTheme';

const THEMES = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'sepia', icon: Palette },
  { value: 'black-and-white', icon: Contrast },
  { value: 'system', icon: Monitor },
] as const;

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const current = THEMES.find((option) => option.value === theme) ?? THEMES[4];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-3 text-muted-foreground"
          title={t.theme.next}
        >
          <current.icon />
          {t.theme.label(t.theme.names[current.value])}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        {THEMES.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => setTheme(option.value)} className="max-md:py-2.5">
            <option.icon className="mr-2 h-4 w-4" />
            {t.theme.names[option.value]}
            {option.value === theme && <Check className="ml-auto h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
