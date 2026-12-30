import { ConfirmButton, FormError } from '../components/ui';
import { canManage, type SalonProfile } from './api';
import { ImageUpload } from './ImageUpload';
import { useBusiness, useBusinessMutation } from './useBusiness';

const MAX_GALLERY = 20;

export function SalonImages({ profile: { logo, gallery } }: { profile: SalonProfile }) {
  const { api, roles } = useBusiness();
  const upload = useBusinessMutation(({ kind, file }: { kind: 'LOGO' | 'GALLERY'; file: File }) => api.uploadSalonImage(kind, file));
  const remove = useBusinessMutation(api.deleteSalonImage);
  const editable = canManage(roles, 'business');

  return (
    <>
      <section aria-labelledby="logo" className="space-y-3">
        <h2 id="logo" className="font-semibold text-slate-900">
          Logo
        </h2>
        {logo ? <img src={logo.url} alt="Current logo" className="size-28 rounded-md object-contain" /> : <p>No logo yet.</p>}
        {editable && (
          <div className="flex flex-wrap items-start gap-3">
            <ImageUpload label={logo ? 'Replace logo' : 'Add a logo'} onUpload={(file) => upload.mutateAsync({ kind: 'LOGO', file })} />
            {logo && (
              <ConfirmButton
                label="Remove logo"
                question="Remove the logo?"
                confirmLabel="Yes, remove logo"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(logo.id)}
              />
            )}
          </div>
        )}
      </section>
      <section aria-labelledby="gallery" className="space-y-3">
        <h2 id="gallery" className="font-semibold text-slate-900">
          Gallery ({gallery.length} of {MAX_GALLERY})
        </h2>
        {gallery.length > 0 && (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {gallery.map((image, index) => (
              <li key={image.id} className="space-y-2">
                <img src={image.url} alt={`Gallery image ${index + 1}`} loading="lazy" className="aspect-square w-full rounded-md object-cover" />
                {editable && (
                  <ConfirmButton
                    label="Remove"
                    name={`Remove image ${index + 1}`}
                    question={`Remove image ${index + 1}?`}
                    confirmLabel="Yes, remove"
                    disabled={remove.isPending}
                    onConfirm={() => remove.mutate(image.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        <FormError message={remove.error?.message} />
        {editable && gallery.length < MAX_GALLERY && (
          <ImageUpload label="Add a gallery image" onUpload={(file) => upload.mutateAsync({ kind: 'GALLERY', file })} />
        )}
      </section>
    </>
  );
}
