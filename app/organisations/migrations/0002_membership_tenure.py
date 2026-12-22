"""Give each membership a tenure, renewed whenever it starts again (ADR 0015).

Adding the field gives every existing row the same default, because Django
works the default out once. Each row then gets its own, so no two
memberships share a tenure.
"""

import uuid

from django.db import migrations, models


def give_each_membership_its_own_tenure(apps, schema_editor):
    membership = apps.get_model("organisations", "Membership")

    for row in membership.objects.only("pk").iterator():
        membership.objects.filter(pk=row.pk).update(tenure=uuid.uuid4())


class Migration(migrations.Migration):
    dependencies = [
        ("organisations", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="membership",
            name="tenure",
            field=models.UUIDField(default=uuid.uuid4, editable=False),
        ),
        migrations.RunPython(give_each_membership_its_own_tenure, migrations.RunPython.noop),
    ]
