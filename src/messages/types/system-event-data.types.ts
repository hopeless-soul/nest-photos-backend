export interface ParticipantEventData {
    subject: { id: string; username: string };
}

export interface RenameEventData {
    from: string;
    to: string;
}

export interface AvatarEventData {
    from: string;
    to: string;
}

export type SystemEventData = ParticipantEventData | RenameEventData | AvatarEventData | null;
