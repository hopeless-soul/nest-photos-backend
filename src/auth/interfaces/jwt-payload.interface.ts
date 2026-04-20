import { Role } from "src/users/enums/role.enum";

export interface JwtPayload {
    userId: number;
    email: string;
    username: string;
    roles: Role[];
}