"use client";

import { useState } from 'react';
import { Copy, Code, Check, Zap } from 'lucide-react';
import { copyToClipboard } from '@/lib/notes/clipboard';
import { Button } from '@/components/ui/button';
import { useEnvironment } from '@/components/providers/environment-provider';
import { HighlightedContent } from '@/components/notes/highlighted-content';

interface SnippetNoteProps {
    content: string;
    copyMode: 'active' | 'passive';
}

export function SnippetNote({ content, copyMode }: SnippetNoteProps) {
    const [copied, setCopied] = useState(false);
    const [isGlowing, setIsGlowing] = useState(false);
    const env = useEnvironment();
    // Resolve {{variables}} against the selected environment for the copied value.
    const resolvedContent = env ? env.substitute(content) : content;

    const handleCopy = async (e?: React.MouseEvent) => {
        e?.stopPropagation();
        const success = await copyToClipboard(resolvedContent);
        if (success) {
            setCopied(true);
            setIsGlowing(true);
            setTimeout(() => {
                setCopied(false);
                setIsGlowing(false);
            }, 2000);
        }
    };

    const handleClick = () => {
        if (copyMode === 'active') {
            handleCopy();
        }
    };

    return (
        <div
            className={`group relative flex items-start gap-3 p-3 rounded-lg bg-primary/10 border transition-all ${isGlowing
                    ? 'border-primary'
                    : 'border-primary/20 hover:border-primary/40'
                } ${copyMode === 'active' ? 'cursor-pointer' : ''}`}
            onClick={handleClick}
        >
         {
             copyMode === 'active' ? (
                 <Zap className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            ) : (
                <Code className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            )
         }   
            <pre className="flex-1 text-xs md:text-sm font-mono whitespace-pre-wrap break-words text-foreground/90 min-w-0 overflow-x-auto">
                <HighlightedContent text={content} environment={env?.selectedEnvironment ?? null} />
            </pre>
            {copyMode === 'passive' && (
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleCopy}
                    className="h-8 w-8 text-primary hover:bg-primary/20"
                    title="Copy snippet"
                >
                    {copied ? (
                        <Check className="w-4 h-4 text-success" />
                    ) : (
                        <Copy className="w-4 h-4" />
                    )}
                </Button>
            )}
            {copyMode === 'active' && copied && (
                <Check className="w-4 h-4 text-success" />
            )}
        </div>
    );
}
