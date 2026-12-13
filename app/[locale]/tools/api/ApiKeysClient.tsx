'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import { Button, Center, Field, Flex, Input, Textarea } from '@chakra-ui/react';
import { useToast } from '@utils/theme/toast';
import { trackEventWhenReady } from '@utils/umami';
import { createApiKey, deleteApiKey, type CreateApiKeyResult } from './actions';

const IncreaseAPIModal = dynamic(() => import('@components/Modal/IncreaseAPILimitModal'), {
  ssr: false,
});

type ApiKeysContextValue = {
  revealedSecrets: Record<number, string>;
  revealSecret: (keyId: number, apiKey: string) => void;
  hideSecret: (keyId: number) => void;
  openLimitModal: (keyId: number) => void;
};

const ApiKeysContext = createContext<ApiKeysContextValue | null>(null);

function useApiKeysContext() {
  const ctx = useContext(ApiKeysContext);
  if (!ctx) {
    throw new Error('ApiKeysContext must be used inside ApiKeysProvider');
  }
  return ctx;
}

export type ApiKeysProviderProps = {
  initialKeysCount: number;
  initialActiveKeysCount: number;
  canCreateKeys: boolean;
  children: ReactNode;
};

export function ApiKeysProvider({
  initialKeysCount,
  initialActiveKeysCount,
  canCreateKeys,
  children,
}: ApiKeysProviderProps) {
  const [revealedSecrets, setRevealedSecrets] = useState<Record<number, string>>({});
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null);
  const trackedViewRef = useRef(false);

  useEffect(() => {
    if (trackedViewRef.current) return;
    trackedViewRef.current = true;

    trackEventWhenReady('api-keys-view', {
      keys: initialKeysCount,
      activeKeys: initialActiveKeysCount,
      canCreate: canCreateKeys,
    });
  }, [initialKeysCount, initialActiveKeysCount, canCreateKeys]);

  const revealSecret = (keyId: number, apiKey: string) => {
    setRevealedSecrets((prev) => ({ ...prev, [keyId]: apiKey }));
  };

  const hideSecret = (keyId: number) => {
    setRevealedSecrets((prev) => {
      if (!(keyId in prev)) return prev;
      const next = { ...prev };
      delete next[keyId];
      return next;
    });
  };

  const openLimitModal = (keyId: number) => {
    window.umami?.track('api-keys-limit-request', { label: 'open' });
    setSelectedKeyId(keyId);
  };

  return (
    <ApiKeysContext.Provider
      value={{
        revealedSecrets,
        revealSecret,
        hideSecret,
        openLimitModal,
      }}
    >
      {selectedKeyId !== null && (
        <IncreaseAPIModal
          isOpen={true}
          onClose={() => setSelectedKeyId(null)}
          key_id={selectedKeyId}
        />
      )}
      {children}
    </ApiKeysContext.Provider>
  );
}

export function RevealedApiKeyField({ keyId }: { keyId: number }) {
  const { revealedSecrets } = useApiKeysContext();
  const secret = revealedSecrets[keyId];

  if (!secret) return null;

  return (
    <Field.Root my={3} fontSize="xs" bg="blackAlpha.500" p={2} borderRadius="md">
      <Field.Label fontSize="sm" color="whiteAlpha.600">
        API Key
      </Field.Label>
      <Input
        size="sm"
        value={secret}
        readOnly
        onCopy={() => window.umami?.track('api-keys-copy')}
        variant="subtle"
        maxW="400px"
      />
      <Field.HelperText fontSize="xs" color="whiteAlpha.600">
        This is the only time you will see this key, make sure to copy it and keep it secure.
      </Field.HelperText>
    </Field.Root>
  );
}

export function ApiKeyActions({ keyId }: { keyId: number }) {
  const { openLimitModal, hideSecret } = useApiKeysContext();
  const toast = useToast();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = () => {
    window.umami?.track('api-keys-delete', { label: 'click' });
    setIsDeleting(true);

    const prom = deleteApiKey(keyId)
      .then((res) => {
        if (!res.success) {
          throw new Error(res.error);
        }
        hideSecret(keyId);
        window.umami?.track('api-keys-delete', { label: 'success' });
      })
      .catch((e) => {
        window.umami?.track('api-keys-delete', { label: 'error' });
        throw e;
      })
      .finally(() => {
        setIsDeleting(false);
      });

    toast.promise(prom, {
      loading: {
        id: 'api-key-delete-loading',
        title: 'Deleting Key',
      },
      success: {
        id: 'api-key-delete-success',
        title: 'Key Deleted',
        description: 'Your API key has been deactivated and will be removed after 24 hours.',
      },
      error: {
        id: 'api-key-delete-error',
        title: 'Error deleting API Key',
        description: 'An error occurred while deleting the API key.',
      },
    });
  };

  return (
    <Flex gap={2} mt={3}>
      <Button
        variant="outline"
        size="xs"
        disabled={isDeleting}
        onClick={() => openLimitModal(keyId)}
      >
        Request Limit Increase
      </Button>
      <Button
        colorPalette="red"
        variant="outline"
        size="xs"
        loading={isDeleting}
        onClick={handleDelete}
      >
        Delete
      </Button>
    </Flex>
  );
}

export function CreateApiKeyForm({ disabled }: { disabled: boolean }) {
  const { revealSecret } = useApiKeysContext();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    window.umami?.track('api-keys-create', { label: 'click' });

    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (!trimmedName || !trimmedDescription) {
      window.umami?.track('api-keys-create', { label: 'missing-fields' });
      toast({
        id: 'api-key-missing-fields',
        title: 'Missing fields',
        description: 'Please fill in both the name and description fields to create an API key.',
        status: 'warning',
        duration: 5000,
        isClosable: true,
      });
      return;
    }

    setIsLoading(true);

    // Only the request goes inside `try`: a `finally` or conditional logic in it makes the
    // React Compiler skip this whole component.
    let res: CreateApiKeyResult;
    try {
      res = await createApiKey({ name: trimmedName, description: trimmedDescription });
    } catch (e) {
      console.error(e);
      res = {
        success: false,
        error: 'An error occurred while creating the API key.',
        status: 0,
      };
    }

    setIsLoading(false);

    if (!res.success) {
      window.umami?.track('api-keys-create', {
        label: 'error',
        status: res.status,
      });
      toast({
        id: 'api-key-create-error',
        title: 'Error creating API Key',
        description: res.error || 'An error occurred while creating the API key.',
        status: 'error',
        duration: 5000,
        isClosable: true,
      });
      return;
    }

    revealSecret(res.keyId, res.apiKey);
    setName('');
    setDescription('');
    window.umami?.track('api-keys-create', { label: 'success' });
  };

  return (
    <form onSubmit={handleSubmit}>
      <Flex flexFlow="column" gap={4}>
        <Field.Root disabled={disabled || isLoading}>
          <Field.Label>Name</Field.Label>
          <Input
            id="api-key-name"
            name="name"
            variant="subtle"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field.HelperText>Give your API key a name to identify it later</Field.HelperText>
        </Field.Root>
        <Field.Root disabled={disabled || isLoading}>
          <Field.Label>Description</Field.Label>
          <Textarea
            id="api-key-description"
            name="description"
            variant="subtle"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Field.HelperText>
            Provide a brief description on what you will use this API key for
          </Field.HelperText>
        </Field.Root>
        <Center mt={3}>
          <Button
            type="submit"
            colorPalette="purple"
            maxW="200px"
            loading={isLoading}
            disabled={disabled}
          >
            Create API Key
          </Button>
        </Center>
      </Flex>
    </form>
  );
}
