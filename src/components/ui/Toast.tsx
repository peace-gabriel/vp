import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type ToastMessage = {
    id: string;
    type: 'info' | 'success' | 'error';
    text: string;
};

interface ToastStackProps {
    toasts: ToastMessage[];
    onDismiss: (id: string) => void;
}

const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
    return (
        <div className="toast-stack" aria-live="polite">
            <AnimatePresence>
                {toasts.map((toast) => (
                    <motion.div
                        key={toast.id}
                        className={`toast-item toast-${toast.type}`}
                        initial={{ opacity: 0, y: 14, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                        transition={{ duration: 0.2 }}
                        onClick={() => onDismiss(toast.id)}
                    >
                        {toast.type === 'success' && <CheckCircle2 size={16} />}
                        {toast.type === 'error' && <AlertCircle size={16} />}
                        {toast.type === 'info' && <Info size={16} />}
                        <span>{toast.text}</span>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
};

export default ToastStack;
