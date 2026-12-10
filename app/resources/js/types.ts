export interface User {
    id: number;
    name: string;
    email: string;
    role: 'learner' | 'admin';
}

export interface SharedProps {
    name: string;
    auth: { user: User | null };
    [key: string]: unknown;
}
