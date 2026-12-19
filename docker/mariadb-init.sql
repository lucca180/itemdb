-- Grant privileges needed by Prisma's shadow database (`yarn prisma migrate dev`).
GRANT ALL PRIVILEGES ON *.* TO 'db_user'@'%';
FLUSH PRIVILEGES;
