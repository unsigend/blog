export interface Project {
    name: string
    summary: string
    status: 'Live' | 'In Progress' | 'Coming Soon'
    tech: string[]
    role: string
    github?: string[]
    live?: string
    image?: string
    imageStyle?: 'cover' | 'contain'
    imageContainerClass?: string
    imageClass?: string
}

export const featuredProjects: Project[] = [
    {
        name: 'Progress Tracker',
        summary:
            'A web application for tracking reading, course, and paper progress, with statistics, analytics, and cloud storage for files and covers.',
        status: 'Live',
        tech: ['React', 'TypeScript', 'NestJS', 'PostgreSQL', 'Prisma', 'AWS S3'],
        role: 'Built the complete full-stack — React 19 client with TanStack Query, Recharts, and Radix UI; NestJS server following Hexagonal Architecture and DDD, with JWT/OAuth2 auth, Prisma ORM, and AWS S3 integration.',
        github: [
            'https://github.com/unsigend/progress-tracker-client',
            'https://github.com/unsigend/progress-tracker-server',
        ],
        live: 'https://progresstracker-app.vercel.app',
        image: '/projects/progress-tracker.png',
        imageStyle: 'contain',
        imageContainerClass: 'h-52 md:h-56',
    },
]

export const systemsProjects: Project[] = [
    {
        name: 'qdis',
        summary:
            'An in-memory cache server written in Go that implements the Redis Serialization Protocol (RESP), compatible with redis-cli and redis-benchmark.',
        status: 'In Progress',
        tech: ['Go'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/qdis'],
        image: '/projects/qdis.png',
        imageStyle: 'contain',
    },
    {
        name: 'qunix',
        summary:
            'A minimal Unix-like kernel written in C and x86 assembly for i386, covering boot, paging, interrupts, process scheduling, synchronization primitives, and character devices.',
        status: 'In Progress',
        tech: ['C', 'x86 Assembly'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/qunix'],
        image: '/projects/qunix.png',
        imageStyle: 'contain',
    },
    {
        name: 'qlibc',
        summary:
            'A freestanding C standard library for Linux and qunix, implementing a subset of ISO C and POSIX with no host libc dependency, targeting x86_64, i386, and AArch64.',
        status: 'In Progress',
        tech: ['C', 'x86 Assembly', 'AArch64 Assembly'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/qlibc'],
        image: '/projects/qlibc.png',
        imageStyle: 'contain',
    },
    {
        name: 'qgit',
        summary:
            'A Git implementation in C modeled on Git v1.0.0, covering the object model, index, refs, and core plumbing commands. Compatible with standard Git repositories.',
        status: 'In Progress',
        tech: ['C'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/qgit'],
        image: '/projects/qgit.png',
        imageStyle: 'contain',
    },
    {
        name: 'collection',
        summary:
            'A high-performance C data structure library with a clean public API, an integrated test suite, and build targets for library and test artifacts.',
        status: 'In Progress',
        tech: ['C'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/collection'],
        image: '/projects/collection.png',
        imageStyle: 'cover',
        imageContainerClass: 'h-40',
    },
    {
        name: 'util',
        summary:
            'A modular C utility library of independent, zero-dependency modules extending the standard C library. MIT licensed.',
        status: 'Live',
        tech: ['C'],
        role: 'Sole author.',
        github: ['https://github.com/unsigend/util'],
        image: '/projects/util.png',
        imageStyle: 'contain',
    },
]

export const homeFeaturedProjects: Project[] = [
    featuredProjects[0],
    systemsProjects.find((project) => project.name === 'qgit')!,
    systemsProjects.find((project) => project.name === 'qunix')!,
]
